'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCartScope, getOrCreateCart } from '@/lib/cart';
import { estimateLineUnit, estimateSnapshot, isEstimateLine } from '@/lib/estimate-cart';
import { getEurPriceEstimate, getEurSalePrice } from '@/lib/sale-currency';
import { cartUnitMatches, isCartUnitSupported, isStockUnitCompatible } from '@/lib/sale-unit';

export async function addToCart(productId: string, quantity: number, requestedVariantId?: string, forEstimate = false) {
  const parsed = z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(1000), variantId: z.string().optional() }).safeParse({ productId, quantity, variantId: requestedVariantId });
  if (!parsed.success) return { error: 'Ürün miktarını kontrol edin.' };
  const product = await prisma.product.findFirst({ where: { id: parsed.data.productId, isActive: true, sku: { not: { startsWith: 'DEV-' } } }, select: { id: true, sku: true, unit: true, stockUnit: true, stockQuantity: true, currencyCode: true, pricingMode: true, eurSalePrice: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true, regularPrice: true, salePrice: true, _count: { select: { variants: { where: { isActive: true } } } } } });
  if (!product) return { error: 'Bu ürün için doğrulanmış EUR satış fiyatı bulunmuyor veya ürün satışa açık değil.' };
  if (product._count.variants > 0 && !parsed.data.variantId) return { error: 'Lütfen bir seçenek belirleyin.' };
  const variantId = parsed.data.variantId ?? null;
  const variant = variantId ? await prisma.productVariant.findFirst({
    where: { id: variantId, productId, isActive: true },
    select: { id: true, stock: true, eurSalePrice: true, price: true, salePrice: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true },
  }) : null;
  if (variantId !== null && !variant) return { error: 'Ürün seçeneği bulunamadı.' };
  const price = getEurSalePrice(product, variant);
  const estimate = price ? null : getEurPriceEstimate(product, variant);
  if ((!price && !estimate) || forEstimate !== Boolean(estimate)) {
    return { error: 'Fiyat bilgisi değişti. Lütfen sayfayı yenileyin.' };
  }
  if (!estimate && !isCartUnitSupported(product.unit)) return { error: 'Bu satış birimiyle sipariş desteği henüz hazır değil.' };
  if (!estimate && !isStockUnitCompatible(product.unit, product.stockUnit)) return { error: 'Bu ürünün stok birimi henüz doğrulanmadı.' };
  const unitSnapshot = estimate ? estimateSnapshot(product.unit,estimate.displayUnit,variantId) : product.unit;
  const availableStock = variant?.stock ?? product.stockQuantity;
  if (!estimate && availableStock < quantity) return { error: `Stokta en fazla ${availableStock} ${product.unit} bulunuyor.` };
  const cart = await getOrCreateCart();
  const current = await prisma.cartItem.findFirst({
    where: { cartId: cart.id, productId, variantId },
    select: { id: true, quantity: true, unitSnapshot: true },
  });
  if (current && (estimate ? current.unitSnapshot !== unitSnapshot : !cartUnitMatches(product.unit,current.unitSnapshot))) {
    return { error: 'Ürünün satış birimi değişti. Devam etmek için eski sepet satırını kaldırın.' };
  }
  const nextQuantity = (current?.quantity ?? 0) + quantity;
  if (estimate && nextQuantity > 1000) return { error: 'Ürün miktarını kontrol edin.' };
  if (!estimate && nextQuantity > availableStock) return { error: `Sepette toplam en fazla ${availableStock} ${product.unit} olabilir.` };
  if (current) await prisma.cartItem.update({ where: { id: current.id }, data: { quantity: nextQuantity } });
  else await prisma.cartItem.create({ data: { cartId: cart.id, productId, variantId, quantity, unitSnapshot } });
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
  const item = await prisma.cartItem.findFirst({ where: { id, cartId: cart.id }, include: { product: { select: { id: true, sku: true, unit: true, stockUnit: true, stockQuantity: true, isActive: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true, _count: { select: { variants: { where: { isActive: true } } } } } }, variant: { select: { id: true, productId: true, stock: true, isActive: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true } } } });
  if (!item || !parsed.success) return;
  if (isEstimateLine(item.unitSnapshot)) {
    if (!estimateLineUnit(item)) return;
    await prisma.cartItem.update({ where: { id }, data: { quantity: parsed.data } });
    revalidatePath('/sepet');
    return;
  }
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
