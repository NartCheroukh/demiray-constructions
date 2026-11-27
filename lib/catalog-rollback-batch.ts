import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { normalizeSku } from './catalog-workbook';

export type RollbackItem = { kind: 'price' | 'sku'; status: 'revert' | 'skip'; label: string; from: string; to: string; reason: string; ref: Record<string, string | null> };

export async function revertCatalogBatch(client: PrismaClient, actorId: string, runId: string, items: RollbackItem[]) {
  return client.$transaction(async (tx) => {
    const skuItems = items.filter((item) => item.kind === 'sku');
    const priceItems = items.filter((item) => item.kind === 'price');
    const productIds = [...new Set(items.map((item) => item.ref.productId).filter((id): id is string => Boolean(id)))];
    const entityIds = [...new Set(skuItems.map((item) => item.ref.variantId ?? item.ref.productId).filter((id): id is string => Boolean(id)))];
    const [histories, logs, products, variants] = await Promise.all([
      tx.priceHistory.findMany({ where: { productId: { in: productIds }, field: 'eurSalePrice' } }),
      tx.auditLog.findMany({ where: { entityId: { in: entityIds }, entity: { in: ['Product', 'ProductVariant'] }, action: { in: ['product_updated', 'catalog_sku_assigned', 'catalog_sku_rolled_back'] } } }),
      tx.product.findMany({ select: { id: true, sku: true } }),
      tx.productVariant.findMany({ where: { sku: { not: null } }, select: { id: true, productId: true, sku: true } }),
    ]);
    const historyById = new Map(histories.map((entry) => [entry.id, entry]));
    const logById = new Map(logs.map((entry) => [entry.id, entry]));
    const owners = new Map<string, Set<string>>();
    const addOwner = (sku: string | null, id: string) => {
      if (!sku) return;
      const key = normalizeSku(sku);
      const set = owners.get(key) ?? new Set<string>();
      set.add(id);
      owners.set(key, set);
    };
    for (const product of products) addOwner(product.sku, `p:${product.id}`);
    for (const variant of variants) addOwner(variant.sku, `v:${variant.id}`);

    type Change = { productId: string; variantId: string | null; version: string; sku?: RollbackItem; price?: RollbackItem };
    const targets = new Map<string, Change>();
    const restoredSkus = new Set<string>();
    for (const item of items) {
      const { productId, variantId, version } = item.ref;
      if (!productId || !version) throw new Error('Kayıt sürümü doğrulanamadı; geri alma durduruldu.');
      const key = variantId ? `v:${variantId}` : `p:${productId}`;
      const target = targets.get(key) ?? { productId, variantId, version };
      if (target.productId !== productId || target.version !== version || target[item.kind]) throw new Error('Geri alma kayıtları tutarsız; yeniden inceleyin.');
      target[item.kind] = item;
      targets.set(key, target);
    }

    for (const item of priceItems) {
      const entry = historyById.get(item.ref.historyId ?? '');
      if (!entry || entry.productId !== item.ref.productId || entry.variantId !== item.ref.variantId || !entry.newEurPrice ||
        histories.some((later) => later.id !== entry.id && later.productId === entry.productId && later.variantId === entry.variantId && later.createdAt >= entry.createdAt)) {
        throw new Error('Fiyat geçmişi değişti; geri alma durduruldu, tekrar inceleyin.');
      }
    }
    for (const item of skuItems) {
      const original = logById.get(item.ref.logId ?? '');
      const entityId = item.ref.variantId ?? item.ref.productId;
      if (!original || original.entityId !== entityId || original.entity !== (item.ref.variantId ? 'ProductVariant' : 'Product') ||
        logs.some((later) => later.id !== original.id && later.entityId === entityId && later.entity === original.entity && later.createdAt >= original.createdAt)) {
        throw new Error('Ürün sonradan düzenlendi; geri alma durduruldu, tekrar inceleyin.');
      }
      const data = JSON.parse(original.metadata ?? '{}') as { runId?: string; productId?: string; variantId?: string | null; oldSku?: string | null; newSku?: string };
      if (data.runId !== runId || data.productId !== item.ref.productId || (data.variantId ?? null) !== item.ref.variantId ||
        (data.oldSku ?? null) !== item.ref.oldSku || data.newSku !== item.ref.newSku || (!item.ref.variantId && item.ref.oldSku === null)) {
        throw new Error('SKU işlem kaydı doğrulanamadı; geri alma durduruldu.');
      }
      if (item.ref.oldSku) {
        const key = normalizeSku(item.ref.oldSku);
        const self = item.ref.variantId ? `v:${item.ref.variantId}` : `p:${item.ref.productId}`;
        if (restoredSkus.has(key) || [...(owners.get(key) ?? [])].some((owner) => owner !== self)) {
          throw new Error('Eski SKU başka bir kayıtta kullanılıyor; geri alma durduruldu.');
        }
        restoredSkus.add(key);
      }
    }

    const changes = [...targets.values()];
    const values = (entries: Change[]) => Prisma.join(entries.map((entry) => {
      const history = entry.price ? historyById.get(entry.price.ref.historyId ?? '') : undefined;
      return Prisma.sql`(${entry.variantId ?? entry.productId}::text, ${entry.productId}::text, ${entry.version}::text,
        ${Boolean(entry.sku)}::boolean, ${entry.sku?.ref.newSku ?? null}::text, ${entry.sku?.ref.oldSku ?? null}::text,
        ${Boolean(entry.price)}::boolean, ${history?.newEurPrice?.toString() ?? null}::numeric, ${history?.oldEurPrice?.toString() ?? null}::numeric)`;
    }));
    const productChanges = changes.filter((entry) => !entry.variantId);
    const variantChanges = changes.filter((entry) => entry.variantId);
    if (productChanges.length) {
      const count = await tx.$executeRaw`
        UPDATE "Product" p SET sku = CASE WHEN v.has_sku THEN v.old_sku ELSE p.sku END,
          "eurSalePrice" = CASE WHEN v.has_price THEN v.old_price ELSE p."eurSalePrice" END, "updatedAt" = CURRENT_TIMESTAMP
        FROM (VALUES ${values(productChanges)}) AS v(id, product_id, version, has_sku, new_sku, old_sku, has_price, new_price, old_price)
        WHERE p.id = v.id AND p.xmin::text = v.version
          AND (NOT v.has_sku OR p.sku IS NOT DISTINCT FROM v.new_sku)
          AND (NOT v.has_price OR p."eurSalePrice" IS NOT DISTINCT FROM v.new_price)`;
      if (count !== productChanges.length) throw new Error('Ürün başka bir işlemle değiştirildi; geri alma durduruldu.');
    }
    if (variantChanges.length) {
      const count = await tx.$executeRaw`
        UPDATE "ProductVariant" p SET sku = CASE WHEN v.has_sku THEN v.old_sku ELSE p.sku END,
          "eurSalePrice" = CASE WHEN v.has_price THEN v.old_price ELSE p."eurSalePrice" END
        FROM (VALUES ${values(variantChanges)}) AS v(id, product_id, version, has_sku, new_sku, old_sku, has_price, new_price, old_price)
        WHERE p.id = v.id AND p."productId" = v.product_id AND p.xmin::text = v.version
          AND (NOT v.has_sku OR p.sku IS NOT DISTINCT FROM v.new_sku)
          AND (NOT v.has_price OR p."eurSalePrice" IS NOT DISTINCT FROM v.new_price)`;
      if (count !== variantChanges.length) throw new Error('Varyant başka bir işlemle değiştirildi; geri alma durduruldu.');
    }
    if (priceItems.length) {
      const batchId = `EURRB-${randomUUID()}`;
      await tx.priceUpdateBatch.create({ data: { batchId, actorId, field: 'eurSalePrice', operation: 'MANUAL', value: 0, rounding: 'NONE', filtersJson: JSON.stringify({ source: 'ROLLBACK', rollbackOf: runId }), productCount: priceItems.length, reason: 'Excel aktarımı geri alma' } });
      await tx.priceHistory.createMany({ data: priceItems.map((item) => {
        const entry = historyById.get(item.ref.historyId!)!;
        return { productId: entry.productId, actorId, batchId, field: 'eurSalePrice', operation: 'MANUAL', variantId: entry.variantId, source: 'ROLLBACK', oldEurPrice: entry.newEurPrice, newEurPrice: entry.oldEurPrice, oldCurrency: 'EUR', newCurrency: entry.oldEurPrice ? 'EUR' : entry.oldCurrency, reason: `Geri alma: ${runId}` };
      }) });
    }
    const suggestions = skuItems.filter((item) => item.ref.rowId && (JSON.parse(logById.get(item.ref.logId!)!.metadata ?? '{}') as { via?: string }).via === 'safe_suggestion');
    if (suggestions.length) await tx.$executeRaw`
      UPDATE "CatalogImportRow" r SET "matchProductId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
      FROM (VALUES ${Prisma.join(suggestions.map((item) => Prisma.sql`(${item.ref.rowId}::text, ${item.ref.productId}::text)`))}) AS v(id, product_id)
      WHERE r.id = v.id AND r."matchProductId" = v.product_id`;
    if (skuItems.length) await tx.auditLog.createMany({ data: skuItems.map((item) => ({
      userId: actorId, action: 'catalog_sku_rolled_back', entity: item.ref.variantId ? 'ProductVariant' : 'Product', entityId: item.ref.variantId ?? item.ref.productId,
      metadata: JSON.stringify({ runId, oldSku: item.ref.newSku, newSku: item.ref.oldSku }),
    })) });
    return items.length;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}
