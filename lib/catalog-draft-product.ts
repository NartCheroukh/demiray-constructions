import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { slugify } from './utils';
import { excelSourceMatchesPrice, hasVerifiedWorkbookSource, workbookUnitMatches } from './eur-pricing';
import { hasBlockingPriceIssue, importSku, normalizeName, normalizeSku } from './catalog-workbook';
import { ensureCatalogBrands, getWorkbookBrandNames } from './catalog-brands';

export class CatalogDraftProductError extends Error {}

export type CatalogDraftProductInput = {
  rowId: string;
  updatedAt: string;
  categoryId: string;
  sku: string;
  productSku: string;
  name: string;
  unit: string;
  variantName: string;
  productPrice: string;
  price: string;
  manualPriceApproved: boolean;
};

function priceValue(value: string) {
  if (!value) return null;
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) throw new CatalogDraftProductError('EUR fiyatı en fazla iki ondalık basamakla girilmelidir.');
  const price = new Prisma.Decimal(value.replace(',', '.'));
  if (price.lte(0) || price.gt(100000000)) throw new CatalogDraftProductError('EUR fiyatı sıfırdan büyük ve en fazla 100.000.000 olmalıdır.');
  return price;
}

export async function createCatalogDraftProduct(client: PrismaClient, actorId: string, input: CatalogDraftProductInput) {
  const name = input.name.trim();
  const unit = input.unit.trim();
  const variantName = input.variantName.trim();
  const sku = importSku(input.sku);
  const productSku = importSku(input.productSku || input.sku);
  if (name.length < 2 || name.length > 180 || !unit || unit.length > 24 ||
    !sku || sku.length > 80 || !productSku || productSku.length > 80 ||
    (variantName && (variantName.length > 80 || normalizeSku(sku) === normalizeSku(productSku)))) {
    throw new CatalogDraftProductError('Ürün adı, satış birimi ve SKU alanlarını doğrulayın. Varyant SKU’su ana ürün SKU’sundan farklı olmalıdır.');
  }
  const rowPrice = priceValue(input.price);
  const productPrice = variantName ? priceValue(input.productPrice) : rowPrice;

  try {
    return await client.$transaction(async (tx) => {
      const row = await tx.catalogImportRow.findUnique({ where: { id: input.rowId } });
      if (!row || row.status !== 'PENDING') throw new CatalogDraftProductError('Bekleyen Excel taslağı bulunamadı.');
      if (row.updatedAt.toISOString() !== input.updatedAt) {
        const prior = row.matchProductId ? await tx.auditLog.findFirst({
          where: { userId: actorId, action: 'catalog_import_draft_product_created', entity: 'Product', entityId: row.matchProductId },
          select: { metadata: true },
        }) : null;
        if (prior?.metadata) {
          try {
            if ((JSON.parse(prior.metadata) as { rowId?: string }).rowId === row.id) {
              return { productId: row.matchProductId!, variantId: row.matchVariantId, reused: true };
            }
          } catch { /* Invalid audit metadata cannot authorize a retry. */ }
        }
        throw new CatalogDraftProductError('Taslak başka bir işlemle değiştirildi; sayfayı yenileyin.');
      }
      if (row.matchProductId) throw new CatalogDraftProductError('Bu satırda katalog eşleşmesi zaten seçili; ürün oluşturmak yerine mevcut eşleşmeyi kullanın.');
      const category = await tx.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
      if (!category) throw new CatalogDraftProductError('Yeni ürün için aktif bir kategori seçin.');
      if (!workbookUnitMatches(row.source, unit)) throw new CatalogDraftProductError('Satış birimi Excel’deki değerle uyuşmuyor.');
      const priceRow = { ...row, eurPrice: rowPrice };
      const needsPriceApproval = Boolean(rowPrice && (!hasVerifiedWorkbookSource(row.source) ||
        !excelSourceMatchesPrice(priceRow) || hasBlockingPriceIssue(row.issues))) || Boolean(variantName && productPrice);
      if (needsPriceApproval && !input.manualPriceApproved) {
        throw new CatalogDraftProductError('Excel fiyat uyarısını gözden geçirip manuel fiyat onayını işaretleyin.');
      }

      const competingRows = await tx.catalogImportRow.findMany({
        where: { importId: row.importId, status: 'PENDING', id: { not: row.id } },
        select: { sku: true },
      });
      const stagedSku = normalizeSku(sku);
      if (competingRows.some((item) => normalizeSku(importSku(item.sku)) === stagedSku)) {
        throw new CatalogDraftProductError('Aynı Excel aktarımında bu SKU başka bir satırda da kullanılıyor.');
      }
      const products = await tx.product.findMany({
        select: { id: true, name: true, sku: true, slug: true, categoryId: true, variants: { select: { sku: true } } },
      });
      const requestedSkus = variantName ? [normalizeSku(productSku), stagedSku] : [stagedSku];
      if (variantName && requestedSkus[0] === requestedSkus[1]) {
        throw new CatalogDraftProductError('Ana ürün ve varyant için farklı SKU değerleri girin.');
      }
      const usedSkus = new Set(products.flatMap((product) => [
        normalizeSku(product.sku),
        ...product.variants.flatMap((variant) => variant.sku ? [normalizeSku(variant.sku)] : []),
      ]));
      if (requestedSkus.some((value) => usedSkus.has(value))) {
        throw new CatalogDraftProductError('SKU katalogdaki başka bir ürün veya varyantta kullanılıyor.');
      }
      if (products.some((product) => normalizeName(product.name) === normalizeName(name))) {
        throw new CatalogDraftProductError('Aynı adla bir katalog ürünü zaten var; mükerrer ürün oluşturulmadı.');
      }

      const baseSlug = slugify(name).slice(0, 140) || 'urun';
      const slugOwner = (value: string) => products.some((product) => product.slug === value);
      let slug = baseSlug;
      if (slugOwner(slug)) slug = `${baseSlug}-${(slugify(productSku) || randomUUID().slice(0, 8)).slice(0, 32)}`;
      if (slugOwner(slug)) slug = `${baseSlug}-${randomUUID().slice(0, 8)}`;
      const pricingMode = productPrice || rowPrice ? 'FIXED' : 'QUOTE_ONLY';
      const sourceBrand = getWorkbookBrandNames(row.source);
      const brand = sourceBrand ? await ensureCatalogBrands(tx, sourceBrand) : null;
      const product = await tx.product.create({
        data: {
          name,
          slug,
          sku: productSku,
          brandId: brand?.primaryId ?? undefined,
          regularPrice: productPrice?.toNumber() ?? 0,
          eurSalePrice: productPrice,
          currencyCode: 'EUR',
          pricingMode,
          unit,
          isActive: false,
          categoryId: category.id,
          ...(variantName ? { variants: { create: {
            name: variantName,
            sku,
            price: rowPrice?.toNumber() ?? null,
            eurSalePrice: rowPrice,
            isActive: false,
            stock: 0,
          } } } : {}),
        },
        select: { id: true, variants: { select: { id: true } } },
      });
      const variantId = product.variants[0]?.id ?? null;

      const updated = await tx.catalogImportRow.updateMany({
        where: { id: row.id, updatedAt: row.updatedAt, status: 'PENDING', matchProductId: null },
        data: {
          sku,
          normalizedSku: normalizeSku(sku),
          name,
          categoryId: category.id,
          eurPrice: rowPrice,
          matchProductId: product.id,
          matchVariantId: variantId,
        },
      });
      if (updated.count !== 1) throw new CatalogDraftProductError('Excel taslağı eşzamanlı olarak değiştirildi; ürün oluşturma geri alındı.');

      const rowAfter = { ...row, sku, name, categoryId: category.id, eurPrice: rowPrice, matchProductId: product.id, matchVariantId: variantId, status: 'PENDING' };
      await tx.auditLog.createMany({ data: [
        {
          userId: actorId, action: 'catalog_import_draft_updated', entity: 'CatalogImportRow', entityId: row.id,
          metadata: JSON.stringify({
            manualMatchApproved: true, manualPriceApproved: input.manualPriceApproved,
            before: { sku: row.sku, name: row.name, price: row.eurPrice?.toString() ?? null, categoryId: row.categoryId, productId: row.matchProductId, variantId: row.matchVariantId, status: row.status },
            after: { sku: rowAfter.sku, name: rowAfter.name, price: rowAfter.eurPrice?.toString() ?? null, categoryId: rowAfter.categoryId, productId: rowAfter.matchProductId, variantId: rowAfter.matchVariantId, status: rowAfter.status },
          }),
        },
        {
          userId: actorId, action: 'catalog_import_draft_product_created', entity: 'Product', entityId: product.id,
          metadata: JSON.stringify({
            rowId: row.id, importId: row.importId, productId: product.id, variantId,
            skuBefore: null, skuAfter: productSku, eurBefore: null, eurAfter: productPrice?.toFixed(2) ?? null,
            variantSku: variantId ? sku : null, variantEur: variantId ? rowPrice?.toFixed(2) ?? null : null,
            name, categoryId: category.id, unit, active: false, imageCreated: false,
          }),
        },
      ] });

      const prices = [
        ...(productPrice ? [{ variantId: null, price: productPrice }] : []),
        ...(variantId && rowPrice ? [{ variantId, price: rowPrice }] : []),
      ];
      if (prices.length) {
        const batchId = `EUR-${randomUUID()}`;
        await tx.priceUpdateBatch.create({ data: {
          batchId, actorId, field: 'eurSalePrice', operation: 'MANUAL', value: 0, rounding: 'NONE',
          filtersJson: JSON.stringify({ source: 'EXCEL_DRAFT', importId: row.importId, rowId: row.id }),
          productCount: prices.length, reason: 'Pasif Excel ürün taslağı',
        } });
        await tx.priceHistory.createMany({ data: prices.map(({ variantId: priceVariantId, price }) => ({
          productId: product.id, actorId, batchId, field: 'eurSalePrice', operation: 'MANUAL',
          variantId: priceVariantId, importId: row.importId, source: 'EXCEL',
          oldEurPrice: null, newEurPrice: price, oldEffectiveEurPrice: null,
          oldPrice: null, oldCurrency: null, newCurrency: 'EUR', reason: 'Pasif Excel ürün taslağı oluşturuldu',
        })) });
      }
      return { productId: product.id, variantId, reused: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
  } catch (error) {
    if (error instanceof CatalogDraftProductError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new CatalogDraftProductError('SKU veya ürün bağlantısı başka bir işlemde oluşturuldu; yenileyip tekrar inceleyin.');
    }
    throw error;
  }
}
