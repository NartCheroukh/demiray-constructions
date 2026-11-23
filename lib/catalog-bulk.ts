import { Prisma, type PrismaClient } from '@prisma/client';
import { SKU_TRANSACTION } from './catalog-sku-apply';
import { countHeldReasons, suggestSkuAssignments } from './catalog-suggestions';
import { applyEurPrices, excelSourceMatchesPrice, hasVerifiedWorkbookSource, type EurPriceInput } from './eur-pricing';
import { categoriesCompatible, hasBlockingPriceIssue, ISSUE, namesCompatible, normalizeSku } from './catalog-workbook';

type Db = PrismaClient | Prisma.TransactionClient;

export async function catalogVersions(db: Db, importId: string) {
  const [products, variants, rows] = await Promise.all([
    db.$queryRaw<Array<{ id: string; version: string }>>`SELECT id, xmin::text AS version FROM "Product"`,
    db.$queryRaw<Array<{ id: string; version: string }>>`SELECT id, xmin::text AS version FROM "ProductVariant"`,
    db.$queryRaw<Array<{ id: string; version: string }>>`SELECT id, xmin::text AS version FROM "CatalogImportRow" WHERE "importId" = ${importId}`,
  ]);
  return { products: new Map(products.map((row) => [row.id, row.version])), variants: new Map(variants.map((row) => [row.id, row.version])), rows: new Map(rows.map((row) => [row.id, row.version])) };
}

// Each call does a bounded amount of work so it fits serverless time limits; the UI repeats calls until nothing remains.
export const SKU_STEP_SIZE = 100;
export const EUR_STEP_SIZE = 12;

async function loadSuggestionData(db: Db, importId: string) {
  const [rows, products] = await Promise.all([
    db.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } }),
    db.product.findMany({ select: { id: true, name: true, sku: true, eurSalePrice: true, category: { select: { name: true, parent: { select: { name: true } } } }, variants: { select: { id: true, sku: true } } } }),
  ]);
  return { rows, products };
}

export async function previewSafeSkuSuggestions(client: Db, importId: string) {
  const { rows, products } = await loadSuggestionData(client, importId);
  const { safe, held } = suggestSkuAssignments(rows, products);
  return { totalRows: rows.length, safe: safe.length, held: held.length, reasons: countHeldReasons(held), sample: safe.slice(0, 12) };
}

/**
 * Assigns up to `limit` safe suggestions in one transaction using a handful of set-based statements. Suggestions are
 * re-evaluated against the current catalog inside the transaction, so anything that stopped being safe is skipped.
 */
export async function applySafeSkuSuggestions(client: PrismaClient, actorId: string, importId: string, limit = SKU_STEP_SIZE, options: { allowed?: Set<string>; expectedSku?: Map<string, string>; expectedNewSku?: Map<string, string>; expectedEur?: Map<string, string>; expectedNewEur?: Map<string, string>; expectedProduct?: Map<string, string>; expectedProductVersion?: Map<string, string>; expectedRowVersion?: Map<string, string>; runId?: string } = {}) {
  try {
    return await client.$transaction(async (tx) => {
      const fresh = await loadSuggestionData(tx, importId);
      const versions = options.expectedProductVersion ? await catalogVersions(tx, importId) : null;
      // Only rows approved in the preview, and only while the catalog still holds the SKU the preview showed.
      const verifiedRows = new Map(fresh.rows.filter((row) => hasVerifiedWorkbookSource(row.source)).map((row) => [row.id, row]));
      const productsById = new Map(fresh.products.map((product) => [product.id, product]));
      const all = suggestSkuAssignments(fresh.rows, fresh.products).safe.filter((item) => {
        const row = verifiedRows.get(item.rowId);
        const product = productsById.get(item.productId);
        return Boolean(row && product && (!options.allowed || options.allowed.has(item.rowId)) &&
          (!options.expectedSku || options.expectedSku.get(item.rowId) === item.oldSku) &&
          (!options.expectedNewSku || options.expectedNewSku.get(item.rowId) === item.newSku) &&
          (!options.expectedProduct || options.expectedProduct.get(item.rowId) === item.productId) &&
          (!options.expectedProductVersion || options.expectedProductVersion.get(item.rowId) === versions?.products.get(item.productId)) &&
          (!options.expectedRowVersion || options.expectedRowVersion.get(item.rowId) === versions?.rows.get(item.rowId)) &&
          (!options.expectedEur || options.expectedEur.get(item.rowId) === (product.eurSalePrice?.toFixed(2) ?? '')) &&
          (!options.expectedNewEur || options.expectedNewEur.get(item.rowId) === (row.eurPrice?.toFixed(2) ?? '')));
      });
      const batch = all.slice(0, limit);
      if (!batch.length) return { assigned: 0, remaining: 0, failure: null as string | null };
      const claimed = await tx.$executeRaw`
        UPDATE "CatalogImportRow" AS r SET "matchProductId" = v.product_id, "updatedAt" = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(batch.map((item) => Prisma.sql`(${item.rowId}::text, ${item.productId}::text)`))}) AS v(row_id, product_id)
        WHERE r.id = v.row_id AND r.status = 'PENDING' AND r."matchProductId" IS NULL AND r."matchVariantId" IS NULL`;
      if (claimed !== batch.length) throw new Error('Taslak başka bir işlemle değiştirildi.');
      const renamed = await tx.$executeRaw`
        UPDATE "Product" AS p SET sku = v.new_sku, "updatedAt" = CURRENT_TIMESTAMP
        FROM (VALUES ${Prisma.join(batch.map((item) => Prisma.sql`(${item.productId}::text, ${item.oldSku}::text, ${item.newSku}::text)`))}) AS v(id, old_sku, new_sku)
        WHERE p.id = v.id AND p.sku = v.old_sku`;
      if (renamed !== batch.length) throw new Error('Ürün başka bir işlemle değiştirildi.');
      const savedVersions = await tx.$queryRaw<Array<{ id: string; version: string }>>`
        SELECT id, xmin::text AS version FROM "Product" WHERE id IN (${Prisma.join(batch.map((item) => item.productId))})`;
      const versionById = new Map(savedVersions.map((item) => [item.id, item.version]));
      if (savedVersions.length !== batch.length) throw new Error('Ürün sürümü doğrulanamadı.');
      const savedRowVersions = await tx.$queryRaw<Array<{ id: string; version: string }>>`
        SELECT id, xmin::text AS version FROM "CatalogImportRow" WHERE id IN (${Prisma.join(batch.map((item) => item.rowId))})`;
      const rowVersionById = new Map(savedRowVersions.map((item) => [item.id, item.version]));
      if (savedRowVersions.length !== batch.length) throw new Error('Excel kaydı sürümü doğrulanamadı.');
      await tx.auditLog.createMany({ data: batch.map((item) => ({
        userId: actorId, action: 'catalog_sku_assigned', entity: 'Product', entityId: item.productId,
        metadata: JSON.stringify({ importId, rowId: item.rowId, productId: item.productId, variantId: null, oldSku: item.oldSku, newSku: item.newSku, version: versionById.get(item.productId), rowVersion: rowVersionById.get(item.rowId), via: 'safe_suggestion', runId: options.runId ?? null }),
      })) });
      return { assigned: batch.length, remaining: all.length - batch.length, failure: null as string | null };
    }, SKU_TRANSACTION);
  } catch (error) {
    return { assigned: 0, remaining: -1, failure: error instanceof Error ? error.message : 'SKU ataması tamamlanamadı.' };
  }
}

export type EurSkipReason =
  | 'not_pending' | 'no_match' | 'no_price' | 'price_issue' | 'name_mismatch' | 'duplicate_in_file' | 'catalog_duplicate'
  | 'source_mismatch' | 'sku_mismatch' | 'invalid_sku' | 'category_mismatch' | 'shared_target' | 'unchanged';

export const EUR_SKIP_LABELS: Record<EurSkipReason, string> = {
  not_pending: 'Bekleyen değil',
  no_match: 'Katalogla eşleşmemiş',
  no_price: 'Excel fiyatı yok',
  price_issue: 'Fiyat sorunu (geçersiz, bayat veya okunamıyor)',
  name_mismatch: 'Excel adı katalogdaki ürünle uyuşmuyor',
  duplicate_in_file: 'Dosyada yinelenen SKU',
  catalog_duplicate: 'SKU katalogda birden fazla kayıtta',
  source_mismatch: 'Taslak fiyatı Excel N değerinden farklı',
  sku_mismatch: 'Excel SKU’su katalog SKU’suyla aynı değil',
  invalid_sku: 'Excel SKU değeri geçersiz',
  category_mismatch: 'Excel kategori bilgisi katalogla uyuşmuyor',
  shared_target: 'Aynı ürün veya varyantı birden fazla satır hedefliyor',
  unchanged: 'EUR fiyatı zaten aynı',
};

export type ReadyEurRow = EurPriceInput & { rowId: string; rowUpdatedAt: string; name: string };

export async function selectReadyEurRows(db: Db, importId: string) {
  const rows = await db.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } });
  const [products, skuProducts, skuVariants] = await Promise.all([
    db.product.findMany({ where: { id: { in: [...new Set(rows.map((row) => row.matchProductId).filter((id): id is string => Boolean(id)))] } }, include: { variants: true, category: { include: { parent: true } } } }),
    db.product.findMany({ select: { id: true, sku: true } }),
    db.productVariant.findMany({ where: { sku: { not: null } }, select: { id: true, sku: true } }),
  ]);
  const productById = new Map(products.map((product) => [product.id, product]));
  const skuTargets = new Map<string, number>();
  for (const { sku } of skuProducts) skuTargets.set(normalizeSku(sku), (skuTargets.get(normalizeSku(sku)) ?? 0) + 1);
  for (const { sku } of skuVariants) if (sku) skuTargets.set(normalizeSku(sku), (skuTargets.get(normalizeSku(sku)) ?? 0) + 1);
  const fileCounts = new Map<string, number>();
  for (const row of rows) fileCounts.set(row.normalizedSku, (fileCounts.get(row.normalizedSku) ?? 0) + 1);

  const skipped: Array<{ rowId: string; sku: string; reason: EurSkipReason }> = [];
  const candidates: ReadyEurRow[] = [];
  for (const row of rows) {
    const skip = (reason: EurSkipReason) => skipped.push({ rowId: row.id, sku: row.sku, reason });
    if (row.status !== 'PENDING') { skip('not_pending'); continue; }
    if (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku)) { skip('invalid_sku'); continue; }
    if (!row.eurPrice) { skip('no_price'); continue; }
    if (hasBlockingPriceIssue(row.issues)) { skip('price_issue'); continue; }
    const product = row.matchProductId ? productById.get(row.matchProductId) : undefined;
    if (!product) { skip('no_match'); continue; }
    const variant = row.matchVariantId ? product.variants.find((item) => item.id === row.matchVariantId) : null;
    if (row.matchVariantId && !variant) { skip('no_match'); continue; }
    const sku = variant ? variant.sku : product.sku;
    if (!sku || normalizeSku(sku) !== row.normalizedSku || normalizeSku(row.sku) !== row.normalizedSku) { skip('sku_mismatch'); continue; }
    if (!row.name.trim() || !namesCompatible(row.name, product.name, variant?.name)) { skip('name_mismatch'); continue; }
    if (!categoriesCompatible([row.categoryLabel, row.generalName], product.category)) { skip('category_mismatch'); continue; }
    if ((fileCounts.get(row.normalizedSku) ?? 0) > 1) { skip('duplicate_in_file'); continue; }
    if ((skuTargets.get(row.normalizedSku) ?? 0) !== 1) { skip('catalog_duplicate'); continue; }
    if (!excelSourceMatchesPrice(row)) { skip('source_mismatch'); continue; }
    const current = variant ? variant.eurSalePrice : product.eurSalePrice;
    if (current?.equals(row.eurPrice)) { skip('unchanged'); continue; }
    candidates.push({
      productId: product.id, variantId: variant?.id ?? null, sku, expectedPrice: current?.toFixed(2) ?? null,
      productUpdatedAt: product.updatedAt.toISOString(), price: row.eurPrice.toFixed(2), rowId: row.id, rowUpdatedAt: row.updatedAt.toISOString(), name: product.name,
      ...(variant ? { variantPrice: variant.price, variantSalePrice: variant.salePrice } : {}),
    });
  }
  const perTarget = new Map<string, number>();
  for (const item of candidates) perTarget.set(item.variantId ? `v:${item.variantId}` : `p:${item.productId}`, (perTarget.get(item.variantId ? `v:${item.variantId}` : `p:${item.productId}`) ?? 0) + 1);
  const ready: ReadyEurRow[] = [];
  for (const item of candidates) {
    if ((perTarget.get(item.variantId ? `v:${item.variantId}` : `p:${item.productId}`) ?? 0) > 1) skipped.push({ rowId: item.rowId, sku: item.sku, reason: 'shared_target' });
    else ready.push(item);
  }
  return { totalRows: rows.length, ready, skipped };
}

export function summarizeSkipped(skipped: Array<{ reason: EurSkipReason }>) {
  const counts: Partial<Record<EurSkipReason, number>> = {};
  for (const { reason } of skipped) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}

export async function previewReadyEurPrices(client: Db, importId: string) {
  const { totalRows, ready, skipped } = await selectReadyEurRows(client, importId);
  return { totalRows, ready: ready.length, skipped: skipped.length, reasons: summarizeSkipped(skipped), sample: ready.slice(0, 12).map(({ sku, name, price, expectedPrice }) => ({ sku, name, price, expectedPrice })) };
}

// Items of one product stay in the same transaction because a product update changes the version its variants were read at.
function takeStep(items: ReadyEurRow[], limit: number) {
  const groups = new Map<string, ReadyEurRow[]>();
  for (const item of items) groups.set(item.productId, [...(groups.get(item.productId) ?? []), item]);
  const step: ReadyEurRow[] = [];
  for (const group of groups.values()) {
    if (step.length && step.length + group.length > limit) break;
    step.push(...group);
  }
  return step;
}

const toInput = (item: ReadyEurRow): EurPriceInput => ({
  productId: item.productId, variantId: item.variantId, sku: item.sku, expectedPrice: item.expectedPrice,
  productUpdatedAt: item.productUpdatedAt, variantPrice: item.variantPrice, variantSalePrice: item.variantSalePrice,
  price: item.price, rowId: item.rowId, rowUpdatedAt: item.rowUpdatedAt,
});

/** Applies the next bounded group of ready rows; `remaining` is what is still ready afterwards (-1 after a failure). */
export async function applyReadyEurPrices(client: PrismaClient, actorId: string, importId: string, limit = EUR_STEP_SIZE, options: { allowed?: Set<string>; expectedEur?: Map<string, string>; expectedNewEur?: Map<string, string>; expectedProduct?: Map<string, string>; expectedVariant?: Map<string, string>; expectedNewSku?: Map<string, string>; expectedProductVersion?: Map<string, string>; expectedVariantVersion?: Map<string, string>; expectedRowVersion?: Map<string, string>; runId?: string } = {}) {
  const selected = await selectReadyEurRows(client, importId);
  const versions = options.expectedProductVersion ? await catalogVersions(client, importId) : null;
  // Only approved rows, and only while the stored EUR price is still the one the preview showed ('' = none).
  const ready = selected.ready.filter((item) => (!options.allowed || options.allowed.has(item.rowId)) && (!options.expectedEur || options.expectedEur.get(item.rowId) === (item.expectedPrice ?? '')) && (!options.expectedNewEur || options.expectedNewEur.get(item.rowId) === item.price) && (!options.expectedProduct || options.expectedProduct.get(item.rowId) === item.productId) && (!options.expectedVariant || options.expectedVariant.get(item.rowId) === (item.variantId ?? '')) && (!options.expectedNewSku || options.expectedNewSku.get(item.rowId) === item.sku) && (!options.expectedRowVersion || options.expectedRowVersion.get(item.rowId) === versions?.rows.get(item.rowId)) && (!options.expectedProductVersion || options.expectedProductVersion.get(item.rowId) === versions?.products.get(item.productId)) && (!item.variantId || !options.expectedVariantVersion || options.expectedVariantVersion.get(item.rowId) === versions?.variants.get(item.variantId)));
  const step = takeStep(ready, limit);
  if (!step.length) return { applied: 0, remaining: 0, batchId: null as string | null, failure: null as string | null };
  try {
    const result = await applyEurPrices(client, actorId, step.map((item) => ({ ...toInput(item), expectedProductVersion: options.expectedProductVersion?.get(item.rowId), expectedVariantVersion: item.variantId ? options.expectedVariantVersion?.get(item.rowId) : undefined, expectedRowVersion: options.expectedRowVersion?.get(item.rowId) })), 'EXCEL', { importId, ...(options.runId ? { runId: options.runId } : {}) });
    return { applied: result.updated, remaining: ready.length - step.length, batchId: result.batchId, failure: null as string | null };
  } catch (error) {
    return { applied: 0, remaining: -1, batchId: null as string | null, failure: error instanceof Error ? error.message : 'EUR fiyatları uygulanamadı.' };
  }
}
