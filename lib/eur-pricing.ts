import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { hasBlockingPriceIssue, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { createIdentityIndex, hasApprovedManualPrice, loadMatchApprovals, resolveApprovedIdentity } from './catalog-identity';
import { getEurSalePrice } from './sale-currency';

export class EurPricingError extends Error {}

export function hasVerifiedWorkbookSource(source: Prisma.JsonValue) {
  const marker = Array.isArray(source) && source.length >= 15 && source.length <= 18 ? source[source.length - 1] : null;
  if (!marker || typeof marker !== 'object' || Array.isArray(marker) || !Array.isArray(source)) return false;
  return marker.value === WORKBOOK_VALIDATION_VERSION && source.length === 18 ||
    marker.value === 'catalog-eur-validation-v6' && source.length === 17 ||
    marker.value === 'catalog-eur-validation-v5' && source.length >= 15 && source.length <= 17 ||
    marker.value === 'catalog-eur-validation-v4' && (source.length === 15 || source.length === 16);
}

// The stored price must equal the workbook's readable total cell.
export function excelSourceMatchesPrice(row: { source: Prisma.JsonValue; eurPrice: Prisma.Decimal | null }) {
  const sourceCell = Array.isArray(row.source) && row.source.length >= 15 && row.source.length <= 18
    ? row.source[Math.min(row.source.length - 2, 15)] : null;
  return Boolean(hasVerifiedWorkbookSource(row.source) && row.eurPrice && sourceCell && typeof sourceCell === 'object' && !Array.isArray(sourceCell) &&
    typeof sourceCell.value === 'number' && Number.isFinite(sourceCell.value) && sourceCell.value > 0 &&
    new Prisma.Decimal(sourceCell.value.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).equals(row.eurPrice));
}

export function workbookUnitMatches(source: Prisma.JsonValue, productUnit: string) {
  if (!Array.isArray(source) || (source.length !== 17 && source.length !== 18) || !hasVerifiedWorkbookSource(source)) return true;
  const cell = source[5];
  if (!cell || typeof cell !== 'object' || Array.isArray(cell) || typeof cell.value !== 'string' || !cell.value.trim()) return true;
  const normalize = (unit: string) => {
    const value = unit.toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();
    return value === 'AD' || value === 'ADET' ? 'ADET' : value;
  };
  return normalize(cell.value) === normalize(productUnit);
}

export type EurPriceInput = {
  productId: string;
  variantId: string | null;
  sku: string;
  expectedPrice: string | null;
  productUpdatedAt: string;
  variantPrice?: number | null;
  variantSalePrice?: number | null;
  price: string;
  rowId?: string;
  rowUpdatedAt?: string;
  expectedProductVersion?: string;
  expectedVariantVersion?: string;
  expectedRowVersion?: string;
};

function parsePrice(value: string) {
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) throw new EurPricingError('Fiyatı en fazla iki ondalık basamakla girin.');
  const price = new Prisma.Decimal(value.replace(',', '.'));
  if (price.lte(0) || price.gt(100000000)) throw new EurPricingError('EUR fiyatı sıfırdan büyük ve en fazla 100.000.000 olmalıdır.');
  return price;
}

export async function applyEurPrices(client: PrismaClient, actorId: string, inputs: EurPriceInput[], source: 'MANUAL' | 'EXCEL', meta: { importId?: string; runId?: string } = {}) {
  return client.$transaction((tx) => applyEurPricesInTx(tx, actorId, inputs, source, meta),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function applyEurPricesInTx(tx: Prisma.TransactionClient, actorId: string, inputs: EurPriceInput[], source: 'MANUAL' | 'EXCEL', meta: { importId?: string; runId?: string } = {}) {
  if (!inputs.length || inputs.length > 100) throw new EurPricingError('1 ile 100 arasında fiyat seçin.');
  if (new Set(inputs.map((item) => item.variantId ? `v:${item.variantId}` : `p:${item.productId}`)).size !== inputs.length) {
    throw new EurPricingError('Aynı ürün veya varyant birden fazla kez seçilemez.');
  }
    const batchId = `EUR-${randomUUID()}`;
    const identityCatalog = source === 'EXCEL' ? await tx.product.findMany({ select: {
      id: true, name: true, sku: true, brand: { select: { name: true } },
      category: { select: { name: true, parent: { select: { name: true } } } },
      variants: { select: { id: true, name: true, sku: true } },
    } }) : [];
    const identities = createIdentityIndex(identityCatalog);
    let updated = 0;
    for (const item of [...inputs].sort((a, b) => Number(Boolean(b.variantId)) - Number(Boolean(a.variantId)))) {
      if (item.expectedProductVersion) {
        const versions = await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "Product" WHERE id = ${item.productId}`;
        if (versions[0]?.version !== item.expectedProductVersion) throw new EurPricingError('Ürün sürümü değişti; yeni önizleme oluşturun.');
      }
      if (item.variantId && item.expectedVariantVersion) {
        const versions = await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "ProductVariant" WHERE id = ${item.variantId}`;
        if (versions[0]?.version !== item.expectedVariantVersion) throw new EurPricingError('Varyant sürümü değişti; yeni önizleme oluşturun.');
      }
      if (item.rowId && item.expectedRowVersion) {
        const versions = await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "CatalogImportRow" WHERE id = ${item.rowId}`;
        if (versions[0]?.version !== item.expectedRowVersion) throw new EurPricingError('Excel kaydı sürümü değişti; yeni önizleme oluşturun.');
      }
      const product = await tx.product.findUnique({ where: { id: item.productId }, include: { variants: { where: { id: item.variantId ?? '' } }, category: { include: { parent: true } } } });
      if (!product || product.updatedAt.toISOString() !== item.productUpdatedAt) throw new EurPricingError('Ürün değiştirildi; yeni önizleme oluşturun.');
      const variant = item.variantId ? product.variants[0] : null;
      if (item.variantId && !variant) throw new EurPricingError('Varyant bulunamadı.');
      if (variant && (variant.price !== item.variantPrice || variant.salePrice !== item.variantSalePrice)) throw new EurPricingError('Varyant fiyatı değiştirildi; yeni önizleme oluşturun.');
      const sku = variant ? variant.sku : product.sku;
      if ((sku ?? '') !== item.sku) throw new EurPricingError('SKU değiştirildi; yeni önizleme oluşturun.');
      const old = variant ? variant.eurSalePrice : product.eurSalePrice;
      if ((old?.toFixed(2) ?? null) !== item.expectedPrice) throw new EurPricingError(`${sku}: EUR fiyatı değiştirildi; yeni önizleme oluşturun.`);
      let price: Prisma.Decimal;
      let importId: string | null = null;
      if (source === 'EXCEL') {
        if (!item.rowId || !item.rowUpdatedAt) throw new EurPricingError('Excel kaydı eksik.');
        const row = await tx.catalogImportRow.findUnique({ where: { id: item.rowId } });
        if (!row || row.status !== 'PENDING' || row.updatedAt.toISOString() !== item.rowUpdatedAt ||
          row.matchProductId !== product.id || row.matchVariantId !== (variant?.id ?? null) || !row.eurPrice) {
          throw new EurPricingError(`${sku}: Excel eşleşmesi veya fiyatı geçersiz; kaydı yeniden inceleyin.`);
        }
        const competing = await tx.catalogImportRow.findMany({
          where: { importId: row.importId, id: { not: row.id }, status: 'PENDING', matchProductId: product.id, matchVariantId: variant?.id ?? null, eurPrice: { not: null } },
        });
        const approvals = await loadMatchApprovals(tx, [row.id, ...competing.map((other) => other.id)]);
        const manualPrice = hasVerifiedWorkbookSource(row.source) && hasApprovedManualPrice(row, approvals.get(row.id));
        if (!manualPrice && !excelSourceMatchesPrice(row)) {
          throw new EurPricingError(`${sku}: fiyat Excel'in algılanan toplam sütunu değeriyle uyuşmuyor; taslakta manuel fiyatı onaylayın.`);
        }
        if (!manualPrice && hasBlockingPriceIssue(row.issues)) throw new EurPricingError(`${sku}: Excel satırında fiyat sorunu var; taslakta fiyatı inceleyin.`);
        if (!workbookUnitMatches(row.source, product.unit)) throw new EurPricingError(`${sku}: Excel birimi katalog satış birimiyle uyuşmuyor; fiyatı manuel inceleyin.`);
        if (!resolveApprovedIdentity(row, identities, approvals.get(row.id))) {
          throw new EurPricingError(`${sku}: ürün kimliği artık güvenilir değil; yeni önizleme oluşturun.`);
        }
        if (competing.some((other) => other.eurPrice && (hasVerifiedWorkbookSource(other.source) && hasApprovedManualPrice(other, approvals.get(other.id)) ||
          !hasBlockingPriceIssue(other.issues) && excelSourceMatchesPrice(other)) &&
          !old?.equals(other.eurPrice) && resolveApprovedIdentity(other, identities, approvals.get(other.id)))) {
          throw new EurPricingError(`${sku}: birden fazla Excel satırı aynı fiyatı hedefliyor; kayıtları inceleyin.`);
        }
        price = row.eurPrice;
        if (price.toFixed(2) !== parsePrice(item.price).toFixed(2)) throw new EurPricingError('Excel fiyatı değiştirildi; yeni önizleme oluşturun.');
        importId = row.importId;
        if (old?.equals(price)) continue;
        const claim = await tx.catalogImportRow.updateMany({ where: { id: row.id, updatedAt: row.updatedAt }, data: { updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) } });
        if (claim.count !== 1) throw new EurPricingError('Excel kaydı değiştirildi.');
      } else {
        price = parsePrice(item.price);
      }
      if (old?.equals(price)) continue;
      if (updated === 0) await tx.priceUpdateBatch.create({ data: {
        batchId, actorId, field: 'eurSalePrice', operation: 'MANUAL', value: 0, rounding: 'NONE',
        filtersJson: JSON.stringify({ source, ...meta }), productCount: 0, reason: source === 'EXCEL' ? 'Excel EUR fiyatı' : 'Manuel EUR fiyatı',
      } });
      const count = variant
        ? await tx.productVariant.updateMany({ where: { id: variant.id, productId: product.id, sku, eurSalePrice: old, price: variant.price, salePrice: variant.salePrice }, data: { eurSalePrice: price } })
        : await tx.product.updateMany({ where: { id: product.id, sku: product.sku, updatedAt: product.updatedAt, eurSalePrice: old }, data: { eurSalePrice: price } });
      if (count.count !== 1) throw new EurPricingError('Fiyat başka bir işlemle değiştirildi.');
      const saved = variant
        ? await tx.productVariant.findUniqueOrThrow({ where: { id: variant.id }, select: { eurSalePrice: true } })
        : await tx.product.findUniqueOrThrow({ where: { id: product.id }, select: { eurSalePrice: true } });
      if (!saved.eurSalePrice?.equals(price)) throw new EurPricingError('Kaydedilen EUR fiyatı doğrulanamadı.');
      await tx.priceHistory.create({ data: {
        productId: product.id, actorId, batchId, field: 'eurSalePrice', operation: 'MANUAL',
        variantId: variant?.id ?? null, importId, source, oldEurPrice: old, newEurPrice: price,
        oldEffectiveEurPrice: getEurSalePrice(product, variant),
        oldPrice: old ? null : variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice),
        oldCurrency: old ? 'EUR' : variant && variant.salePrice === null && variant.price === null ? null : product.currencyCode, newCurrency: 'EUR',
      } });
      if (source === 'EXCEL' && meta.runId) {
        const versions = variant
          ? await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "ProductVariant" WHERE id = ${variant.id}`
          : await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "Product" WHERE id = ${product.id}`;
        if (versions.length !== 1) throw new EurPricingError('Fiyat kaydı sürümü doğrulanamadı.');
        await tx.auditLog.create({ data: {
          userId: actorId, action: 'catalog_import_price_version', entity: variant ? 'ProductVariant' : 'Product', entityId: variant?.id ?? product.id,
          metadata: JSON.stringify({ runId: meta.runId, rowId: item.rowId, productId: product.id, variantId: variant?.id ?? null, version: versions[0].version }),
        } });
      }
      updated += 1;
    }
    if (updated) await tx.priceUpdateBatch.update({ where: { batchId }, data: { productCount: updated } });
    return { updated, batchId: updated ? batchId : null };
}
