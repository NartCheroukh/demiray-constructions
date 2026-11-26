import { Prisma, type PrismaClient } from '@prisma/client';
import { importSku, ISSUE, normalizeSku } from './catalog-workbook';
import { hasVerifiedWorkbookSource } from './eur-pricing';
import { loadMatchApprovals, resolveApprovedIdentity } from './catalog-identity';

type Selection = { id: string; updatedAt: string };

export class CatalogSkuError extends Error {}

export const SKU_TRANSACTION = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 } as const;

export async function applyCatalogSkus(client: PrismaClient, actorId: string, selection: Selection[], via = 'manual') {
  return client.$transaction((tx) => applyCatalogSkusInTx(tx, actorId, selection, via), SKU_TRANSACTION);
}

export async function applyCatalogSkusInTx(tx: Prisma.TransactionClient, actorId: string, selection: Selection[], via = 'manual') {
  if (!selection.length || selection.length > 100 || new Set(selection.map((item) => item.id)).size !== selection.length) {
    throw new CatalogSkuError('1 ile 100 arasında farklı kayıt seçin.');
  }
  {
    const loaded = await tx.catalogImportRow.findMany({ where: { id: { in: selection.map((item) => item.id) } } });
    if (loaded.length !== selection.length) throw new CatalogSkuError('Seçilen kayıtlardan biri bulunamadı.');
    const byId = new Map(loaded.map((row) => [row.id, row]));
    const rows = selection.map((item) => byId.get(item.id)!);
    const versions = new Map(selection.map((item) => [item.id, item.updatedAt]));
    const products = await tx.product.findMany({ select: { id: true, name: true, sku: true, brand: { select: { name: true } }, category: { select: { name: true, parent: { select: { name: true } } } }, variants: { select: { id: true, name: true, sku: true } } } });
    const variants = await tx.productVariant.findMany({ select: { id: true, productId: true, name: true, sku: true } });
    const approvals = await loadMatchApprovals(tx, rows.map((row) => row.id));
    const used = new Map<string, Set<string>>();
    const add = (key: string, target: string) => {
      if (!key) return;
      const entries = used.get(key) ?? new Set<string>();
      entries.add(target);
      used.set(key, entries);
    };
    for (const product of products) {
      add(normalizeSku(product.sku), `p:${product.id}`);
    }
    for (const variant of variants) {
      if (variant.sku) add(normalizeSku(variant.sku), `v:${variant.id}`);
    }
    const targets = new Set<string>();
    let updated = 0;
    for (const row of rows) {
      if (row.updatedAt.toISOString() !== versions.get(row.id)) throw new CatalogSkuError('Taslak değiştirildi; sayfayı yenileyin.');
      if (row.status !== 'PENDING' || !row.name.trim() || !row.sku.trim() || !row.matchProductId) {
        throw new CatalogSkuError(`${row.sku}: bekleyen, adlı ve eşleştirilmiş bir kayıt seçin.`);
      }
      if (!hasVerifiedWorkbookSource(row.source)) throw new CatalogSkuError(`${row.sku}: dosyayı güncel doğrulama için yeniden yükleyin.`);
      if (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku)) throw new CatalogSkuError(`${row.sku}: Excel SKU değeri geçersiz; düzeltilmiş dosyayı yeniden yükleyin.`);
      const newSku = importSku(row.sku);
      const key = normalizeSku(newSku);
      if (!key || key.length > 80 || row.normalizedSku !== key) throw new CatalogSkuError(`${row.sku}: SKU geçersiz.`);
      const duplicate = await tx.catalogImportRow.count({ where: { importId: row.importId, normalizedSku: key, id: { not: row.id } } });
      if (duplicate) throw new CatalogSkuError(`${row.sku}: dosyada yinelenen SKU çözülmelidir.`);
      const target = row.matchVariantId ? `v:${row.matchVariantId}` : `p:${row.matchProductId}`;
      if (targets.has(target)) throw new CatalogSkuError('Aynı ürün veya varyant bir işlemde birden fazla kez seçilemez.');
      targets.add(target);
      if ([...(used.get(key) ?? [])].some((entry) => entry !== target)) throw new CatalogSkuError(`${row.sku}: SKU başka bir ürün veya varyantta kullanılıyor.`);
      const product = products.find((item) => item.id === row.matchProductId);
      const variant = row.matchVariantId ? variants.find((item) => item.id === row.matchVariantId && item.productId === row.matchProductId) : null;
      if (!product || (row.matchVariantId && !variant)) throw new CatalogSkuError(`${row.sku}: eşleşen ürün veya varyant bulunamadı.`);
      if (!resolveApprovedIdentity(row, products, approvals.get(row.id))) throw new CatalogSkuError(`${row.sku}: ürün kimliği doğrulanamadı; eşleşmeyi onaylayın.`);
      const oldSku = row.matchVariantId ? variant!.sku : product.sku;
      if (oldSku === newSku) continue;
      const claimed = await tx.catalogImportRow.updateMany({ where: { id: row.id, updatedAt: row.updatedAt, status: 'PENDING' }, data: { updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) } });
      if (claimed.count !== 1) throw new CatalogSkuError('Taslak başka bir işlemle değiştirildi; sayfayı yenileyin.');
      if (row.matchVariantId) {
        const result = await tx.productVariant.updateMany({ where: { id: row.matchVariantId, productId: row.matchProductId, sku: oldSku }, data: { sku: newSku } });
        if (result.count !== 1) throw new CatalogSkuError('Varyant başka bir işlemle değiştirildi.');
        const saved = await tx.productVariant.findUniqueOrThrow({ where: { id: row.matchVariantId }, select: { sku: true } });
        if (saved.sku !== newSku) throw new CatalogSkuError('Varyant SKU doğrulanamadı.');
      } else {
        const result = await tx.product.updateMany({ where: { id: row.matchProductId, sku: oldSku! }, data: { sku: newSku } });
        if (result.count !== 1) throw new CatalogSkuError('Ürün başka bir işlemle değiştirildi.');
        const saved = await tx.product.findUniqueOrThrow({ where: { id: row.matchProductId }, select: { sku: true } });
        if (saved.sku !== newSku) throw new CatalogSkuError('Ürün SKU doğrulanamadı.');
      }
      if (oldSku) used.get(normalizeSku(oldSku))?.delete(target);
      add(key, target);
      await tx.auditLog.create({ data: {
        userId: actorId,
        action: 'catalog_sku_assigned',
        entity: row.matchVariantId ? 'ProductVariant' : 'Product',
        entityId: row.matchVariantId ?? row.matchProductId,
        metadata: JSON.stringify({ importId: row.importId, rowId: row.id, productId: row.matchProductId, variantId: row.matchVariantId, oldSku, newSku, via }),
      } });
      updated += 1;
    }
    return { updated };
  }
}
