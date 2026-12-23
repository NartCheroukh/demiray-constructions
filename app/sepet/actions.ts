'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCartScope, getOrCreateCart } from '@/lib/cart';
import { getEurSalePrice } from '@/lib/sale-currency';
import { cartUnitMatches, isCartUnitSupported, isStockUnitCompatible } from '@/lib/sale-unit';

export async function addToCart(productId: string, quantity: number, variantId?: string) {
  const parsed = z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(1000), variantId: z.string().optional() }).safeParse({ productId, quantity, variantId });
  if (!parsed.success) return { error: 'Ürün miktarını kontrol edin.' };
  const product = await prisma.product.findFirst({ where: { id: parsed.data.productId, isActive: true, pricingMode: 'FIXED', sku: { not: { startsWith: 'DEV-' } } }, select: { id: true, sku: true, unit: true, stockUnit: true, stockQuantity: true, currencyCode: true, pricingMode: true, eurSalePrice: true, regularPrice: true, salePrice: true, _count: { select: { variants: { where: { isActive: true } } } } } });
  if (!product) return { error: 'Bu ürün için doğrulanmış EUR satış fiyatı bulunmuyor veya ürün satışa açık değil.' };
  if (!isCartUnitSupported(product.unit)) return { error: 'Bu satış birimiyle sipariş desteği henüz hazır değil.' };
  if (!isStockUnitCompatible(product.unit, product.stockUnit)) return { error: 'Bu ürünün stok birimi henüz doğrulanmadı.' };
  if (product._count.variants > 0 && !parsed.data.variantId) return { error: 'Lütfen bir seçenek belirleyin.' };
  let variantStock: number | null = null;
  if (parsed.data.variantId) {
    const variant = await prisma.productVariant.findFirst({ where: { id: parsed.data.variantId, productId, isActive: true }, select: { id: true, stock: true, eurSalePrice: true, price: true, salePrice: true } });
    if (!variant) return { error: 'Ürün seçeneği bulunamadı.' };
    if (!getEurSalePrice(product, variant)) return { error: 'Bu seçenek için doğrulanmış EUR fiyatı bulunmuyor.' };
    variantStock = variant.stock;
  } else if (!getEurSalePrice(product)) return { error: 'Bu ürün için doğrulanmış EUR satış fiyatı bulunmuyor.' };
  const availableStock = variantStock ?? product.stockQuantity;
  if (availableStock < parsed.data.quantity) return { error: `Stokta en fazla ${availableStock} ${product.unit} bulunuyor.` };
  const cart = await getOrCreateCart();
  const current = await prisma.cartItem.findFirst({ where: { cartId: cart.id, productId, variantId: parsed.data.variantId ?? null }, select: { id: true, quantity: true, unitSnapshot: true } });
  if (current && !cartUnitMatches(product.unit, current.unitSnapshot)) return { error: 'Ürünün satış birimi değişti. Devam etmek için eski sepet satırını kaldırın.' };
  const nextQuantity = (current?.quantity ?? 0) + parsed.data.quantity;
  if (nextQuantity > availableStock) return { error: `Sepette toplam en fazla ${availableStock} ${product.unit} olabilir.` };
  if (current) await prisma.cartItem.update({ where: { id: current.id }, data: { quantity: nextQuantity } });
  else await prisma.cartItem.create({ data: { cartId: cart.id, productId, variantId: parsed.data.variantId ?? null, quantity, unitSnapshot: product.unit } });
  revalidatePath('/sepet');
  return { success: true };
}

export async function updateCartQuantity(formData: FormData) {
  const scope = await getCartScope();
  const cart = await prisma.cart.findFirst({ where: scope.userId ? { userId: scope.userId } : { sessionId: scope.sessionId, userId: null }, select: { id: true } });
  if (!cart) return;
  const id = String(formData.get('id') ?? '');
  const quantity = Number(formData.get('quantity'));
  const parsed = z.number().int().min(1).max(1000).safeParse(quantity);
  const item = await prisma.cartItem.findFirst({ where: { id, cartId: cart.id }, include: { product: { select: { unit: true, stockUnit: true, stockQuantity: true, isActive: true } }, variant: { select: { stock: true, isActive: true } } } });
  if (!item || !parsed.success) return;
  if (!isCartUnitSupported(item.product.unit)) throw new Error('Bu satış birimiyle sipariş desteği henüz hazır değil.');
  const available = item.variant?.stock ?? item.product.stockQuantity;
  if (!isStockUnitCompatible(item.product.unit, item.product.stockUnit) || !cartUnitMatches(item.product.unit, item.unitSnapshot)) {
    throw new Error('Satış veya stok birimi değişti; ürünü sepetten kaldırıp yeniden kontrol edin.');
  }
  if (!item.product.isActive || (item.variantId && !item.variant?.isActive) || parsed.data > available) return;
  await prisma.cartItem.update({ where: { id }, data: { quantity: parsed.data } });
  revalidatePath('/sepet');
}

export async function removeCartItem(formData: FormData) {
  const scope = await getCartScope();
  const cart = await prisma.cart.findFirst({ where: scope.userId ? { userId: scope.userId } : { sessionId: scope.sessionId, userId: null }, select: { id: true } });
  if (!cart) return;
  await prisma.cartItem.deleteMany({ where: { id: String(formData.get('id') ?? ''), cartId: cart.id } });
  revalidatePath('/sepet');
}
