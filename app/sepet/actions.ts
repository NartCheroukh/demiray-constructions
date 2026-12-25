'use server';

import { sizeRule, validSizes, sizeCounts, vestOptions } from '@/lib/workwear';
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
  if (sizeRule(product.sku)) return { error: 'Lütfen beden dağılımını ürün sayfasından seçin.' };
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
  if (!item || !parsed.success || sizeRule(item.product.sku)) return;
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
  const item = await prisma.cartItem.findFirst({
    where: { id: String(formData.get('id') ?? ''), cartId: cart.id },
    select: { id: true, productId: true, product: { select: { sku: true } } },
  });
  if (!item) return;
  const scopeFilter = sizeRule(item.product.sku) ? { productId: item.productId } : { id: item.id };
  await prisma.cartItem.deleteMany({ where: { ...scopeFilter, cartId: cart.id } });
  revalidatePath('/sepet');
}

export async function saveSizes(productId: string, counts: number[], replaceIds?: string[]): Promise<{error?: string}> {
  const input = z.object({
    productId: z.string().min(1).max(100),
    counts: z.array(z.number().int().min(0).max(1000)).min(6).max(vestOptions.length),
    replaceIds: z.array(z.string().min(1).max(100)).min(1).max(100).optional(),
  }).safeParse({productId, counts, replaceIds});
  if (!input.success) return {error:'Bedenleri ve miktarları kontrol edin.'};
  const cart = await getOrCreateCart();
  try {
    const error = await prisma.$transaction(async tx => {
      const product = await tx.product.findFirst({
        where: { id: productId, isActive: true },
        include: { variants: { where: { isActive: true } } },
      });
      const rule = product && sizeRule(product.sku);
      if (!product || !rule || !validSizes(product.sku, counts) || !getEurSalePrice(product)
        || !cartUnitMatches(product.unit, 'adet') || !isStockUnitCompatible(product.unit, product.stockUnit)) {
        return 'Bedenleri, miktarları ve ürün bilgilerini kontrol edin.';
      }
      const rows = await tx.cartItem.findMany({ where: { cartId: cart.id, productId }, include: { variant: true } });
      if (replaceIds && (rows.length !== replaceIds.length || rows.some(row => !replaceIds.includes(row.id)))) {
        return 'Sepetiniz değişti. Sayfayı yenileyin.';
      }
      let next = counts;
      if (!replaceIds && rows.length) {
        const previous = sizeCounts(product.sku, rows.map(row => ({...row, product})));
        if (!previous || rows.some(row=>!cartUnitMatches(product.unit,row.unitSnapshot))) {
          return 'Önce sepetteki eski beden seçimini güncelleyin veya kaldırın.';
        }
        next = counts.map((n,i) => n + previous[i]);
      }
      if (!validSizes(product.sku, next) || next.reduce((a,b)=>a+b,0) > product.stockQuantity) {
        return 'Sepetteki toplam miktar stok sınırını aşıyor.';
      }
      const data = [];
      for (const [index, size] of rule.sizes.entries()) {
        const quantity = next[index];
        if (!quantity) continue;
        const matches = product.variants.filter(v=>v.name===size);
        if (matches.length !== 1 || quantity > matches[0].stock) return 'Seçtiğiniz beden için yeterli stok yok.';
        data.push({ cartId:cart.id, productId, variantId:matches[0].id, quantity, unitSnapshot:product.unit });
      }
      if (rows.length) await tx.cartItem.deleteMany({where:{cartId:cart.id,productId}});
      await tx.cartItem.createMany({data});
      return null;
    }, {isolationLevel:'Serializable',timeout:10000});
    if (error) return {error};
  } catch {
    return {error:'Sepet güncellenemedi. Tekrar deneyin.'};
  }
  revalidatePath('/sepet');
  return {};
}
