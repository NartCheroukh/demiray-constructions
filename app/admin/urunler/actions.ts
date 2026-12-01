'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin-access';
import { slugify } from '@/lib/utils';
import { nextSortOrder, normalizeCategoryOrder } from '@/lib/catalog-order';
import { nextCategorySku, nextCategorySkus } from '@/lib/sku';
import { isStockUnitCompatible, saleUnitsMatch } from '@/lib/sale-unit';

const productSchema = z.object({
  name: z.string().trim().min(2).max(180),
  slug: z.string().trim().max(180).optional(),
  sku: z.string().trim().min(2).max(80).optional(),
  barcode: z.string().trim().max(80).optional(),
  shortDescription: z.string().trim().max(500).optional(),
  description: z.string().trim().max(10000).optional(),
  regularPrice: z.number().min(0).max(100000000),
  currencyCode: z.enum(['TRY', 'EUR', 'USD', 'GBP']),
  pricingMode: z.enum(['FIXED', 'QUOTE_ONLY']),
  salePrice: z.number().positive().max(100000000).optional(),
  costPrice: z.number().min(0).max(100000000).optional(),
  vatRate: z.number().min(0).max(100),
  stockQuantity: z.number().int().min(0).max(100000000),
  lowStockThreshold: z.number().int().min(0).max(100000000),
  unit: z.string().trim().min(1).max(24),
  brandId: z.string().optional(),
  categoryId: z.string().optional(),
  imageUrl: z.string().url().optional(),
  isActive: z.boolean(),
  isFeatured: z.boolean(),
  isBestseller: z.boolean(),
  isNew: z.boolean(),
  sortOrder: z.number().int().min(0).max(100000),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  customsShippingNote: z.string().trim().max(240).optional(),
}).refine((product) => product.pricingMode === 'QUOTE_ONLY' || product.regularPrice > 0, {
  message: 'Sabit fiyatlı ürünler için normal fiyat girilmelidir.',
  path: ['regularPrice'],
}).refine((product) => product.salePrice === undefined || product.salePrice <= product.regularPrice, {
  message: 'İndirimli fiyat normal fiyattan yüksek olamaz.',
  path: ['salePrice'],
});

const mediaImagesSchema = z.array(z.object({
  productImageId: z.string().optional(),
  mediaAssetId: z.string().optional(),
  altText: z.string().max(240).optional(),
  isPrimary: z.boolean(),
  sortOrder: z.number().int().min(0),
}).refine((image) => Boolean(image.productImageId) !== Boolean(image.mediaAssetId))).max(20);
const attributesSchema = z.array(z.object({ key: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(240) })).max(50);
const variantsSchema = z.object({
  enabled: z.boolean(),
  type: z.string().trim().max(60),
  items: z.array(z.object({
    id: z.string().optional(),
    name: z.string().trim().min(1).max(80),
    sku: z.string().trim().max(80).optional(),
    imageUrl: z.string().url().max(2000).optional(),
    price: z.number().positive().max(100000000).nullable(),
    salePrice: z.number().positive().max(100000000).nullable(),
    stock: z.number().int().min(0).max(100000000),
    isActive: z.boolean(),
  })).max(100),
});

function textValue(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? '').trim();
  return value || undefined;
}

function numberValue(formData: FormData, key: string, fallback = 0) {
  const value = String(formData.get(key) ?? '').trim();
  return value ? Number(value) : fallback;
}

export type SaveProductResult = { ok: true } | { ok: false; error: string };

// Sunucu eylemlerinde fırlatılan hatalar üretimde maskelenir; bu yüzden sonuç nesnesi döndürülür.
export async function saveProduct(formData: FormData): Promise<SaveProductResult> {
  try {
    await saveProductInternal(formData);
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('NEXT_REDIRECT') || (error as { digest?: string }).digest?.startsWith('NEXT_REDIRECT'))) throw error;
    if (error instanceof ProductInputError) return { ok: false, error: error.message };
    if (error instanceof Error && error.message.includes('SKU_ALREADY_EXISTS')) return { ok: false, error: 'Bu SKU zaten kullanılıyor. Lütfen başka bir kod seçin.' };
    console.error('Product save failed:', error);
    return { ok: false, error: 'Ürün kaydedilemedi. Lütfen tekrar deneyin.' };
  }
}

class ProductInputError extends Error {}

export async function suggestProductSku(categoryId: string): Promise<{ ok: true; sku: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    if (!categoryId) throw new ProductInputError('Önce bir kategori seçin.');
    const sku = await prisma.$transaction((transaction) => nextCategorySku(transaction, categoryId));
    return { ok: true, sku };
  } catch (error) {
    if (error instanceof ProductInputError) return { ok: false, error: error.message };
    if (error instanceof Error && error.message === 'Bu kategori için SKU kısaltması tanımlanmalıdır.') return { ok: false, error: error.message };
    console.error('SKU suggestion failed:', error);
    return { ok: false, error: 'SKU önerisi oluşturulamadı.' };
  }
}

async function saveProductInternal(formData: FormData) {
  const admin = await requireAdmin();
  const id = textValue(formData, 'id');
  const name = String(formData.get('name') ?? '').trim();
  const slug = textValue(formData, 'slug') ?? slugify(name);
  const imageUrl = textValue(formData, 'imageUrl');
  let attributes: z.infer<typeof attributesSchema>;
  try { attributes = attributesSchema.parse(JSON.parse(String(formData.get('attributes') ?? '[]'))); }
  catch { throw new ProductInputError('Teknik özellikleri kontrol edin.'); }
  let mediaImages: z.infer<typeof mediaImagesSchema>;
  try {
    mediaImages = mediaImagesSchema.parse(JSON.parse(String(formData.get('mediaImages') ?? '[]')));
  } catch {
    throw new ProductInputError('Ürün görsellerini kontrol edin.');
  }
  let variantInput: z.infer<typeof variantsSchema>;
  try { variantInput = variantsSchema.parse(JSON.parse(String(formData.get('variants') ?? '{"enabled":false,"type":"","items":[]}'))); }
  catch { throw new ProductInputError('Varyant alanlarını kontrol edin.'); }
  const variantItems = variantInput.enabled ? variantInput.items : [];
  if (variantInput.enabled && (!variantInput.type || variantItems.length === 0)) throw new ProductInputError('Varyant türü ve en az bir varyant girin.');
  if (new Set(variantItems.map((item) => item.name.toLowerCase())).size !== variantItems.length) throw new ProductInputError('Varyant değerleri benzersiz olmalıdır.');
  const variantSkus = variantItems.flatMap((item) => item.sku ? [item.sku] : []);
  if (new Set(variantSkus).size !== variantSkus.length) throw new ProductInputError('Varyant SKU değerleri benzersiz olmalıdır.');
  if (variantItems.some((item) => item.price !== null && item.salePrice !== null && item.salePrice > item.price)) throw new ProductInputError('Varyant indirimli fiyatı normal fiyattan yüksek olamaz.');
  if (mediaImages.filter((image) => image.isPrimary).length > 1) throw new ProductInputError('Yalnızca bir ana görsel seçilebilir.');
  if (new Set(mediaImages.map((image) => image.productImageId ?? image.mediaAssetId)).size !== mediaImages.length) throw new ProductInputError('Aynı görsel birden fazla seçilemez.');
  const result = productSchema.safeParse({
    name,
    slug,
    sku: textValue(formData, 'sku'),
    barcode: textValue(formData, 'barcode'),
    shortDescription: textValue(formData, 'shortDescription'),
    description: textValue(formData, 'description'),
    regularPrice: numberValue(formData, 'regularPrice'),
    currencyCode: formData.get('currencyCode'),
    pricingMode: formData.get('pricingMode') === 'QUOTE_ONLY' ? 'QUOTE_ONLY' : 'FIXED',
    salePrice: textValue(formData, 'salePrice') ? numberValue(formData, 'salePrice') : undefined,
    costPrice: textValue(formData, 'costPrice') ? numberValue(formData, 'costPrice') : undefined,
    vatRate: numberValue(formData, 'vatRate', 20),
    stockQuantity: numberValue(formData, 'stockQuantity'),
    lowStockThreshold: numberValue(formData, 'lowStockThreshold', 5),
    unit: String(formData.get('unit') ?? 'adet').trim(),
    brandId: textValue(formData, 'brandId'),
    categoryId: textValue(formData, 'categoryId'),
    imageUrl,
    isActive: formData.get('isActive') === 'on',
    isFeatured: formData.get('isFeatured') === 'on',
    isBestseller: formData.get('isBestseller') === 'on',
    isNew: formData.get('isNew') === 'on',
    sortOrder: numberValue(formData, 'sortOrder', 0),
    seoTitle: textValue(formData, 'seoTitle'),
    seoDescription: textValue(formData, 'seoDescription'),
    customsShippingNote: textValue(formData, 'customsShippingNote'),
  });
  if (!result.success) throw new ProductInputError(`Ürün alanlarını kontrol edin: ${result.error.issues.map((issue) => issue.path.join('.')).filter(Boolean).join(', ')}`);

  const duplicateSlug = await prisma.product.findUnique({ where: { slug: result.data.slug } });
  if (duplicateSlug && duplicateSlug.id !== id) throw new ProductInputError('Bu ürün adresi başka bir üründe kullanılıyor.');
  if (result.data.categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: result.data.categoryId },
      select: { isActive: true },
    });
    if (!category?.isActive) throw new ProductInputError('Seçilen kategori bulunamadı veya pasif.');
  }
  if (result.data.brandId && !(await prisma.brand.findUnique({ where: { id: result.data.brandId, isActive: true } }))) {
    throw new ProductInputError('Seçilen marka bulunamadı veya pasif.');
  }

  const existing = id ? await prisma.product.findUnique({ where: { id }, include: { images: { orderBy: { sortOrder: 'asc' } } } }) : null;
  if (id && !existing) throw new ProductInputError('Ürün bulunamadı.');
  if (existing && existing.currencyCode !== result.data.currencyCode) {
    throw new ProductInputError('Mevcut ürünün para birimi bu formdan değiştirilemez. Fiyat ve varyantların doğrulanacağı EUR geçiş ekranı henüz hazır değil.');
  }
  const requestedSku = result.data.sku ?? existing?.sku;
  if (requestedSku && variantSkus.includes(requestedSku)) throw new ProductInputError('Ürün SKU’su ve varyant SKU’ları birbirinden farklı olmalıdır.');
  if (requestedSku) {
    const duplicateSku = await prisma.product.findUnique({ where: { sku: requestedSku } });
    if (duplicateSku && duplicateSku.id !== id) throw new ProductInputError('Bu SKU başka bir üründe kullanılıyor.');
    if (requestedSku !== existing?.sku) {
      const variantSku = await prisma.productVariant.findFirst({ where: { sku: requestedSku }, select: { sku: true } });
      if (variantSku) throw new ProductInputError(`Bu SKU bir varyantta kullanılıyor: ${variantSku.sku}`);
    }
  }
  const existingImageIds = new Set(existing?.images.map((image) => image.id) ?? []);
  if (mediaImages.some((image) => image.productImageId && !existingImageIds.has(image.productImageId))) throw new ProductInputError('Ürün görseli bu ürüne ait değil.');
  const assetIds = mediaImages.flatMap((image) => image.mediaAssetId ? [image.mediaAssetId] : []);
  const assets = assetIds.length ? await prisma.mediaAsset.findMany({ where: { id: { in: assetIds } } }) : [];
  if (assets.length !== assetIds.length || assets.some((asset) => asset.productId && asset.productId !== id)) throw new ProductInputError('Yüklenen görsellerden biri bulunamadı veya başka ürüne bağlı.');
  const stockDelta = existing ? result.data.stockQuantity - existing.stockQuantity : result.data.stockQuantity;
  const { imageUrl: nextImageUrl, sku: submittedSku, ...productFields } = result.data;
  const existingVariants = existing ? await prisma.productVariant.findMany({ where: { productId: existing.id }, select: { id: true, sku: true, stock: true, eurSalePrice: true } }) : [];
  const unitChanged = Boolean(existing && existing.unit !== result.data.unit && !saleUnitsMatch(existing.unit, result.data.unit));
  if (existing && unitChanged && (existing.eurSalePrice || existing.currencyCode === 'EUR' || existingVariants.some((variant) => variant.eurSalePrice))) {
    throw new ProductInputError('Fiyatlı ürünün satış birimi bu formdan değiştirilemez; birim ve fiyat birlikte doğrulanmalıdır.');
  }
  const stockUnit = existing
    ? formData.get('confirmStockUnit') === 'on' ? null : unitChanged ? existing.stockUnit ?? existing.unit : existing.stockUnit
    : null;
  const reconcilingStock = Boolean(existing && formData.get('confirmStockUnit') === 'on' &&
    (unitChanged || !isStockUnitCompatible(existing.unit, existing.stockUnit)));
  if (existing && stockUnit && !isStockUnitCompatible(result.data.unit, stockUnit) &&
      (result.data.stockQuantity !== existing.stockQuantity || variantItems.some((item) => item.id && existingVariants.find((variant) => variant.id === item.id)?.stock !== item.stock))) {
    throw new ProductInputError('Stok birimini doğrulamadan stok miktarlarını değiştiremezsiniz.');
  }
  const existingVariantIds = new Set(existingVariants.map((variant) => variant.id));
  const existingVariantSkus = new Map(existingVariants.map((variant) => [variant.id, variant.sku]));
  if (variantItems.some((item) => item.id && !existingVariantIds.has(item.id))) throw new ProductInputError('Varyant bu ürüne ait değil.');
  if (variantSkus.length) {
    const changedVariantSkus = variantItems
      .filter((item) => item.sku && item.sku !== (item.id ? existingVariantSkus.get(item.id) : null))
      .map((item) => item.sku!);
    const productClash = changedVariantSkus.length
      ? await prisma.product.findFirst({ where: { sku: { in: changedVariantSkus } }, select: { sku: true } })
      : null;
    const clash = changedVariantSkus.length
      ? await prisma.productVariant.findFirst({ where: { sku: { in: changedVariantSkus }, id: { notIn: [...existingVariantIds] } }, select: { sku: true } })
      : null;
    if (productClash) throw new ProductInputError(`Varyant SKU bir üründe kullanılıyor: ${productClash.sku}`);
    if (clash) throw new ProductInputError(`Varyant SKU başka bir üründe kullanılıyor: ${clash.sku}`);
  }
  if (productFields.pricingMode === 'QUOTE_ONLY' && productFields.regularPrice <= 0) productFields.regularPrice = 0.01;

  await prisma.$transaction(async (transaction) => {
    const nextCategoryId = result.data.categoryId ?? null;
    const categoryChanged = Boolean(existing) && (existing!.categoryId ?? null) !== nextCategoryId;
    const movedSortOrder = categoryChanged ? (nextCategoryId ? await nextSortOrder(transaction, nextCategoryId) : 0) : undefined;
    const sku = submittedSku ?? existing?.sku ?? (nextCategoryId ? await nextCategorySku(transaction, nextCategoryId) : null);
    if (!sku) throw new ProductInputError('SKU girin veya otomatik kod üretmek için bir kategori seçin.');
    const data = {
      ...productFields,
      stockUnit,
      sku,
      ...(movedSortOrder === undefined ? {} : { sortOrder: movedSortOrder }),
      slug: result.data.slug || slugify(result.data.name),
      barcode: result.data.barcode ?? null,
      shortDescription: result.data.shortDescription ?? null,
      description: result.data.description ?? null,
      salePrice: result.data.salePrice ?? null,
      costPrice: result.data.costPrice ?? null,
      brandId: result.data.brandId ?? null,
      categoryId: result.data.categoryId ?? null,
      seoTitle: result.data.seoTitle ?? null,
      seoDescription: result.data.seoDescription ?? null,
      variantType: variantInput.enabled ? variantInput.type : null,
    };
    const product = existing
      ? await transaction.product.update({ where: { id }, data })
      : await transaction.product.create({ data });

    if (existing && categoryChanged) {
      if (existing.categoryId) await normalizeCategoryOrder(transaction, existing.categoryId);
      await transaction.auditLog.create({
        data: {
          userId: admin.id,
          action: 'PRODUCT_CATEGORY_CHANGED',
          entity: 'Product',
          entityId: product.id,
          metadata: JSON.stringify({ productId: product.id, productName: product.name, oldCategoryId: existing.categoryId, newCategoryId: nextCategoryId, oldSortOrder: existing.sortOrder, newSortOrder: product.sortOrder, source: 'product_form' }),
        },
      });
    }

    if (existing) {
      const changedPrices = (['regularPrice', 'salePrice', 'costPrice'] as const).flatMap((field) => {
        const oldPrice = existing[field];
        const newPrice = result.data[field] ?? null;
        return oldPrice === newPrice ? [] : [{ field, oldPrice, newPrice }];
      });
      if (changedPrices.length) {
        const batchId = `PRICE-MANUAL-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
        await transaction.priceUpdateBatch.create({ data: { batchId, actorId: admin.id, field: 'multiple', operation: 'MANUAL', value: 0, rounding: 'NONE', filtersJson: JSON.stringify({ productId: product.id }), productCount: 1, reason: 'Ürün düzenleme formu' } });
        for (const change of changedPrices) {
          await transaction.priceHistory.create({ data: { productId: product.id, actorId: admin.id, batchId, field: change.field, oldPrice: change.oldPrice, newPrice: change.newPrice, operation: 'MANUAL', reason: 'Ürün düzenleme formu' } });
        }
      }
    }

    const retainedImageIds = mediaImages.flatMap((image) => image.productImageId ? [image.productImageId] : []);
    const removedAssetIds = existing?.images.filter((image) => !retainedImageIds.includes(image.id)).flatMap((image) => image.mediaAssetId ? [image.mediaAssetId] : []) ?? [];
    await transaction.productImage.deleteMany({ where: { productId: product.id, ...(retainedImageIds.length ? { id: { notIn: retainedImageIds } } : {}) } });
    if (removedAssetIds.length) await transaction.mediaAsset.updateMany({ where: { id: { in: removedAssetIds }, productId: product.id }, data: { productId: null } });
    const primaryIndex = mediaImages.findIndex((image) => image.isPrimary);
    for (const [index, image] of mediaImages.entries()) {
      const imageData = { altText: image.altText || product.name, sortOrder: image.sortOrder, isPrimary: primaryIndex === -1 ? index === 0 : image.isPrimary };
      if (image.productImageId) {
        await transaction.productImage.update({ where: { id: image.productImageId }, data: imageData });
      } else if (image.mediaAssetId) {
        const asset = assets.find((item) => item.id === image.mediaAssetId)!;
        await transaction.productImage.create({ data: { ...imageData, productId: product.id, mediaAssetId: asset.id, storageKey: asset.storageKey, url: asset.url, width: asset.width, height: asset.height } });
        await transaction.mediaAsset.update({ where: { id: asset.id }, data: { productId: product.id } });
      }
    }
    if (nextImageUrl && mediaImages.length === 0) {
      await transaction.productImage.create({ data: { productId: product.id, url: nextImageUrl, altText: product.name, sortOrder: 0, isPrimary: true } });
    }
    await transaction.productAttribute.deleteMany({ where: { productId: product.id } });
    if (attributes.length) await transaction.productAttribute.createMany({ data: attributes.map((attribute) => ({ ...attribute, productId: product.id })) });
    const keptVariantIds = variantItems.flatMap((item) => item.id ? [item.id] : []);
    const droppedVariants = await transaction.productVariant.findMany({ where: { productId: product.id, id: { notIn: keptVariantIds } }, select: { id: true, _count: { select: { cartItems: true } } } });
    // Sepette geçmişi olan varyant silinmez, pasife alınır.
    const deletable = droppedVariants.filter((variant) => variant._count.cartItems === 0 && variantInput.enabled).map((variant) => variant.id);
    const deactivate = droppedVariants.filter((variant) => !deletable.includes(variant.id)).map((variant) => variant.id);
    if (deletable.length) await transaction.productVariant.deleteMany({ where: { id: { in: deletable } } });
    if (deactivate.length) await transaction.productVariant.updateMany({ where: { id: { in: deactivate } }, data: { isActive: false } });
    const variantsNeedingSku = variantItems.filter((item) => !item.sku && !(item.id ? existingVariantSkus.get(item.id) : null));
    const generatedVariantSkus = nextCategoryId && variantsNeedingSku.length
      ? await nextCategorySkus(transaction, nextCategoryId, variantsNeedingSku.length)
      : [];
    let generatedVariantIndex = 0;
    for (const [index, item] of variantItems.entries()) {
      const variantSku = item.sku || (item.id ? existingVariantSkus.get(item.id) : null) || generatedVariantSkus[generatedVariantIndex++];
      if (!variantSku) throw new ProductInputError('Varyant SKU girin veya otomatik kod üretmek için ürüne kategori atayın.');
      const variantData = { name: item.name, sku: variantSku, imageUrl: item.imageUrl ?? null, price: item.price, salePrice: item.salePrice, stock: item.stock, isActive: item.isActive, sortOrder: index + 1 };
      if (item.id) await transaction.productVariant.update({ where: { id: item.id }, data: variantData });
      else await transaction.productVariant.create({ data: { ...variantData, productId: product.id } });
    }
    const variantImageUrls = [...new Set(variantItems.flatMap((item) => item.imageUrl ? [item.imageUrl] : []))];
    if (variantImageUrls.length) {
      await transaction.mediaAsset.updateMany({
        where: { url: { in: variantImageUrls }, productId: null },
        data: { productId: product.id },
      });
    }
    if (stockDelta !== 0 && !reconcilingStock) {
      await transaction.inventoryMovement.create({
        data: {
          productId: product.id,
          type: existing ? 'MANUAL_ADJUSTMENT' : 'INITIAL',
          quantity: stockDelta,
          reason: existing ? 'Stok güncellemesi panel yöneticisinden' : 'Başlangıç stoğu panel yöneticisinden',
          source: 'admin',
        },
      });
    }
    await transaction.auditLog.create({
      data: {
        userId: admin.id,
        action: existing ? 'product_updated' : 'product_created',
        entity: 'Product',
        entityId: product.id,
        metadata: JSON.stringify({ sku: product.sku, stockDelta, regularPrice: product.regularPrice, salePrice: product.salePrice, stockUnit: product.stockUnit, stockUnitConfirmed: formData.get('confirmStockUnit') === 'on', ...(reconcilingStock ? { previousStock: existing?.stockQuantity, previousStockUnit: existing?.stockUnit ?? existing?.unit, previousVariants: existingVariants.map(({ id, stock }) => ({ id, stock })), newStock: product.stockQuantity, newVariants: variantItems.map(({ id, stock }) => ({ id, stock })), newStockUnit: product.unit } : {}) }),
      },
    });
  });

  revalidatePath('/', 'layout');
  revalidatePath('/', 'page');
}

export async function toggleProductActive(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const product = await prisma.product.findUnique({ where: { id }, select: { id: true, isActive: true, slug: true } });
  if (!product) throw new ProductInputError('Ürün bulunamadı.');
  await prisma.$transaction([
    prisma.product.update({ where: { id }, data: { isActive: !product.isActive } }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: product.isActive ? 'product_deactivated' : 'product_activated',
        entity: 'Product',
        entityId: product.id,
        metadata: JSON.stringify({ slug: product.slug }),
      },
    }),
  ]);
  revalidatePath('/', 'layout');
}

export async function deleteProduct(productId: string): Promise<{ ok: false; error: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  let deletedSlug: string | undefined;
  try {
    await prisma.$transaction(async (transaction) => {
      const product = await transaction.product.findUnique({ where: { id: String(productId) }, select: { id: true, name: true, sku: true, slug: true, _count: { select: { orderItems: true } } } });
      if (!product) throw new ProductInputError('Ürün bulunamadı.');
      if (product._count.orderItems > 0) throw new ProductInputError('Bu ürün geçmiş siparişlerde kullanıldığı için silinemez. Bunun yerine devre dışı bırakabilirsiniz.');
      // Sepet kalemleri Product ilişkisinde cascade değildir; görseller, varyantlar, stok ve fiyat geçmişi cascade ile silinir, medya dosyaları korunur.
      await transaction.cartItem.deleteMany({ where: { productId: product.id } });
      await transaction.mediaAsset.updateMany({ where: { productId: product.id }, data: { productId: null } });
      await transaction.product.delete({ where: { id: product.id } });
      await transaction.auditLog.create({ data: { userId: actor.id, action: 'product_deleted', entity: 'Product', entityId: product.id, metadata: JSON.stringify({ name: product.name, sku: product.sku, slug: product.slug }) } });
      deletedSlug = product.slug;
    });
  } catch (error) {
    if (error instanceof ProductInputError) return { ok: false, error: error.message };
    console.error('Product delete failed:', error);
    return { ok: false, error: 'Ürün silinemedi.' };
  }
  revalidatePath('/', 'layout');
  redirect(`/admin/urunler?silindi=${encodeURIComponent(deletedSlug ?? '1')}`);
}
