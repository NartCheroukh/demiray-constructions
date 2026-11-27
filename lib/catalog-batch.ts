import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { catalogVersions, type ApprovedSkuChange } from './catalog-bulk';
import { createIdentityIndex, hasApprovedManualPrice, loadMatchApprovals, resolveApprovedIdentity } from './catalog-identity';
import { excelSourceMatchesPrice, hasVerifiedWorkbookSource, workbookUnitMatches } from './eur-pricing';
import { hasBlockingPriceIssue, importSku, ISSUE, normalizeSku } from './catalog-workbook';
import { getEurSalePrice } from './sale-currency';
import { SKU_TRANSACTION } from './catalog-sku-apply';

const BATCH_SIZE = 100;

export async function applyApprovedSkuBatch(client: PrismaClient, actorId: string, importId: string, changes: ApprovedSkuChange[], runId: string) {
  try {
    return await client.$transaction(async (tx) => {
      const [rows, products, versions] = await Promise.all([
        tx.catalogImportRow.findMany({ where: { importId } }),
        tx.product.findMany({ include: { variants: true, brand: { select: { name: true } }, category: { include: { parent: true } } } }),
        catalogVersions(tx, importId),
      ]);
      const approvals = await loadMatchApprovals(tx, rows.map((row) => row.id));
      const identities = createIdentityIndex(products);
      const rowsById = new Map(rows.map((row) => [row.id, row]));
      const productsById = new Map(products.map((product) => [product.id, product]));
      const skuCounts = new Map<string, number>();
      const targetRows = new Map<string, typeof rows>();
      for (const row of rows) {
        if (row.status !== 'PENDING') continue;
        skuCounts.set(row.normalizedSku, (skuCounts.get(row.normalizedSku) ?? 0) + 1);
        if (row.matchProductId) {
          const target = `${row.matchProductId}:${row.matchVariantId ?? ''}`;
          const list = targetRows.get(target) ?? [];
          list.push(row);
          targetRows.set(target, list);
        }
      }
      const skuOwners = new Map<string, Set<string>>();
      const own = (sku: string | null, target: string) => {
        if (!sku) return;
        const key = normalizeSku(sku);
        const owners = skuOwners.get(key) ?? new Set<string>();
        owners.add(target);
        skuOwners.set(key, owners);
      };
      for (const product of products) {
        own(product.sku, `p:${product.id}`);
        for (const variant of product.variants) own(variant.sku, `v:${variant.id}`);
      }
      const batch: Array<{ change: ApprovedSkuChange; row: typeof rows[number]; product: typeof products[number]; variant: typeof products[number]['variants'][number] | null }> = [];
      const selectedProducts = new Set<string>();
      for (const change of changes) {
        if (batch.length >= BATCH_SIZE) break;
        if (selectedProducts.has(change.productId)) continue;
        const row = rowsById.get(change.rowId);
        const product = productsById.get(change.productId);
        const variant = change.variantId ? product?.variants.find((item) => item.id === change.variantId) : null;
        if (!row || !product || (change.variantId && !variant) || row.status !== 'PENDING' ||
          versions.rows.get(row.id) !== change.rowVersion || versions.products.get(product.id) !== change.productVersion ||
          (variant && versions.variants.get(variant.id) !== change.variantVersion)) continue;
        const currentSku = variant ? variant.sku : product.sku;
        const currentEur = (variant ? variant.eurSalePrice : product.eurSalePrice)?.toFixed(2) ?? '';
        if ((currentSku ?? '') !== change.oldSku || currentEur !== change.oldEur ||
          importSku(row.sku) !== change.newSku || row.normalizedSku !== normalizeSku(change.newSku) ||
          !change.newSku || !hasVerifiedWorkbookSource(row.source) ||
          (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku)) ||
          (skuCounts.get(row.normalizedSku) ?? 0) > 1) continue;
        const identity = resolveApprovedIdentity(row, identities, approvals.get(row.id));
        if (!identity || identity.productId !== change.productId || identity.variantId !== change.variantId) continue;
        const competing = targetRows.get(`${product.id}:${variant?.id ?? ''}`) ?? [];
        if (competing.some((other) => other.id !== row.id && resolveApprovedIdentity(other, identities, approvals.get(other.id)))) continue;
        const ownTarget = variant ? `v:${variant.id}` : `p:${product.id}`;
        if ([...(skuOwners.get(row.normalizedSku) ?? [])].some((owner) => owner !== ownTarget)) continue;
        if (change.verifyPrice) {
          const manualPrice = hasApprovedManualPrice(row, approvals.get(row.id));
          if (!row.eurPrice || row.eurPrice.lte(0) || row.eurPrice.gt(100000000) ||
            row.eurPrice.toFixed(2) !== change.newEur ||
            (!manualPrice && (!excelSourceMatchesPrice(row) || hasBlockingPriceIssue(row.issues))) ||
            !workbookUnitMatches(row.source, product.unit)) continue;
        }
        selectedProducts.add(product.id);
        batch.push({ change, row, product, variant: variant ?? null });
      }
      if (!batch.length) return { assigned: 0, failure: null as string | null };

      const claims = await tx.$queryRaw<Array<{ id: string; version: string }>>`
        UPDATE "CatalogImportRow" AS r SET "updatedAt" = GREATEST(CURRENT_TIMESTAMP, r."updatedAt" + interval '1 millisecond')
        FROM (VALUES ${Prisma.join(batch.map(({ change }) => Prisma.sql`(${change.rowId}::text, ${change.rowVersion}::text)`))}) AS v(id, version)
        WHERE r.id = v.id AND r."importId" = ${importId} AND r.status = 'PENDING' AND r.xmin::text = v.version
        RETURNING r.id, r.xmin::text AS version`;
      if (claims.length !== batch.length) throw new Error('Excel kaydı başka bir işlemle değiştirildi.');
      const rowVersions = new Map(claims.map((claim) => [claim.id, claim.version]));

      const productsBatch = batch.filter((item) => !item.variant);
      const variantsBatch = batch.filter((item) => item.variant);
      const saved: Array<{ id: string; version: string }> = [];
      if (productsBatch.length) saved.push(...await tx.$queryRaw<Array<{ id: string; version: string }>>`
        UPDATE "Product" AS p SET sku = v.new_sku, "eurSalePrice" = CASE WHEN v.apply_price THEN v.new_eur ELSE p."eurSalePrice" END, "updatedAt" = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(productsBatch.map(({ change }) => Prisma.sql`(${change.productId}::text, ${change.productVersion}::text, ${change.oldSku}::text, ${change.newSku}::text, ${change.oldEur || null}::numeric, ${change.newEur || null}::numeric, ${change.verifyPrice}::boolean)`))}) AS v(id, version, old_sku, new_sku, old_eur, new_eur, apply_price)
        WHERE p.id = v.id AND p.xmin::text = v.version AND p.sku = v.old_sku AND p."eurSalePrice" IS NOT DISTINCT FROM v.old_eur
        RETURNING p.id, p.xmin::text AS version`);
      if (variantsBatch.length) saved.push(...await tx.$queryRaw<Array<{ id: string; version: string }>>`
        UPDATE "ProductVariant" AS p SET sku = v.new_sku, "eurSalePrice" = CASE WHEN v.apply_price THEN v.new_eur ELSE p."eurSalePrice" END
        FROM (VALUES ${Prisma.join(variantsBatch.map(({ change }) => Prisma.sql`(${change.variantId}::text, ${change.productId}::text, ${change.variantVersion}::text, ${change.oldSku || null}::text, ${change.newSku}::text, ${change.oldEur || null}::numeric, ${change.newEur || null}::numeric, ${change.verifyPrice}::boolean)`))}) AS v(id, product_id, version, old_sku, new_sku, old_eur, new_eur, apply_price)
        WHERE p.id = v.id AND p."productId" = v.product_id AND p.xmin::text = v.version AND p.sku IS NOT DISTINCT FROM v.old_sku AND p."eurSalePrice" IS NOT DISTINCT FROM v.old_eur
        RETURNING p.id, p.xmin::text AS version`);
      if (saved.length !== batch.length) throw new Error('Katalog kaydı başka bir işlemle değiştirildi.');
      const savedVersions = new Map(saved.map((item) => [item.id, item.version]));
      const priced = batch.filter((item) => item.change.verifyPrice);
      const batchId = `EUR-${randomUUID()}`;
      if (priced.length) {
        await tx.priceUpdateBatch.create({ data: {
          batchId, actorId, field: 'eurSalePrice', operation: 'MANUAL', value: 0, rounding: 'NONE',
          filtersJson: JSON.stringify({ source: 'EXCEL', importId, runId }), productCount: priced.length, reason: 'Excel EUR fiyatı',
        } });
        await tx.priceHistory.createMany({ data: priced.map(({ row, product, variant }) => {
          const old = variant ? variant.eurSalePrice : product.eurSalePrice;
          return {
            productId: product.id, actorId, batchId, field: 'eurSalePrice', operation: 'MANUAL',
            variantId: variant?.id ?? null, importId, source: 'EXCEL', oldEurPrice: old, newEurPrice: row.eurPrice,
            oldEffectiveEurPrice: getEurSalePrice(product, variant),
            oldPrice: old ? null : variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice),
            oldCurrency: old ? 'EUR' : variant && variant.salePrice === null && variant.price === null ? null : product.currencyCode,
            newCurrency: 'EUR',
          };
        }) });
      }
      await tx.auditLog.createMany({ data: batch.flatMap(({ change, product, variant }) => {
        const version = savedVersions.get(variant?.id ?? product.id);
        const rowVersion = rowVersions.get(change.rowId);
        if (!version || !rowVersion) throw new Error('Kaydedilen sürüm doğrulanamadı.');
        const logs = [{
          userId: actorId, action: 'catalog_sku_assigned', entity: variant ? 'ProductVariant' : 'Product', entityId: variant?.id ?? product.id,
          metadata: JSON.stringify({ importId, rowId: change.rowId, productId: product.id, variantId: variant?.id ?? null,
            oldSku: variant ? variant.sku : product.sku, newSku: change.newSku, version, rowVersion, via: 'approved_identity', runId }),
        }];
        if (change.verifyPrice) logs.push({
          userId: actorId, action: 'catalog_import_price_version', entity: variant ? 'ProductVariant' : 'Product', entityId: variant?.id ?? product.id,
          metadata: JSON.stringify({ runId, rowId: change.rowId, productId: product.id, variantId: variant?.id ?? null, version }),
        });
        return logs;
      }) });
      return { assigned: batch.length, failure: null as string | null };
    }, SKU_TRANSACTION);
  } catch (error) {
    return { assigned: 0, failure: error instanceof Error ? error.message : 'SKU ve fiyat aktarımı tamamlanamadı.' };
  }
}
