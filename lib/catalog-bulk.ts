import { Prisma, type PrismaClient } from '@prisma/client';
import { SKU_TRANSACTION } from './catalog-sku-apply';
import { countHeldReasons, suggestSkuAssignments } from './catalog-suggestions';
import { applyEurPrices, applyEurPricesInTx, excelSourceMatchesPrice, hasVerifiedWorkbookSource, workbookUnitMatches, type EurPriceInput } from './eur-pricing';
import { hasBlockingPriceIssue, importSku, ISSUE, normalizeSku } from './catalog-workbook';
import { createIdentityIndex, hasApprovedManualPrice, loadMatchApprovals, resolveApprovedIdentity, type IdentityIndex } from './catalog-identity';

type Db = PrismaClient | Prisma.TransactionClient;
type CatalogVersionRow = {
  rowId: string;
  rowVersion: string;
  productId: string | null;
  productVersion: string | null;
  variantId: string | null;
  variantVersion: string | null;
};
type SkuApplyResult = { assigned: number; failure: string | null };
type SkuSuggestionBatchResult = { assigned: number; remaining: number; failure: string | null };
type EurApplyStepResult = { applied: number; remaining: number; batchId: string | null; failure: string | null };

export function mapCatalogVersionRows(rows: CatalogVersionRow[]) {
  const products = new Map<string, string>();
  const variants = new Map<string, string>();
  for (const row of rows) {
    if (row.productId && row.productVersion) products.set(row.productId, row.productVersion);
    if (row.variantId && row.variantVersion) variants.set(row.variantId, row.variantVersion);
  }
  return {
    products,
    variants,
    rows: new Map(rows.map((row) => [row.rowId, row.rowVersion])),
  };
}

export async function catalogVersions(db: Db, importId: string) {
  const rows = await db.$queryRaw<CatalogVersionRow[]>`
    SELECT
      importRow.id AS "rowId",
      importRow.xmin::text AS "rowVersion",
      product.id AS "productId",
      product.xmin::text AS "productVersion",
      variant.id AS "variantId",
      variant.xmin::text AS "variantVersion"
    FROM "CatalogImportRow" AS importRow
    LEFT JOIN "Product" AS product ON product.id = importRow."matchProductId"
    LEFT JOIN "ProductVariant" AS variant ON variant.id = importRow."matchVariantId"
    WHERE importRow."importId" = ${importId}`;
  return mapCatalogVersionRows(rows);
}

// Each call does a bounded amount of work so it fits serverless time limits; the UI repeats calls until nothing remains.
export const SKU_STEP_SIZE = 100;
export const EUR_STEP_SIZE = 8;

export type ApprovedSkuChange = {
  rowId: string;
  productId: string;
  variantId: string | null;
  oldSku: string;
  newSku: string;
  oldEur: string;
  newEur: string;
  productVersion: string;
  variantVersion: string;
  rowVersion: string;
  verifyPrice: boolean;
};

async function approvedChangeVersions(tx: Prisma.TransactionClient, change: ApprovedSkuChange) {
  const [versions] = await tx.$queryRaw<Array<{ product: string | null; variant: string | null; row: string | null }>>`
    SELECT
      (SELECT xmin::text FROM "Product" WHERE id = ${change.productId}) AS product,
      (SELECT xmin::text FROM "ProductVariant" WHERE id = ${change.variantId}) AS variant,
      (SELECT xmin::text FROM "CatalogImportRow" WHERE id = ${change.rowId}) AS row`;
  return versions;
}

export async function applyApprovedSku(client: PrismaClient, actorId: string, importId: string, change: ApprovedSkuChange, runId: string): Promise<SkuApplyResult> {
  try {
    return await client.$transaction(async (tx) => {
      const [rows, products, versions] = await Promise.all([
        tx.catalogImportRow.findMany({ where: { importId } }),
        tx.product.findMany({ select: {
          id: true, name: true, sku: true, eurSalePrice: true,
          brand: { select: { name: true } }, category: { select: { name: true, parent: { select: { name: true } } } },
          variants: { select: { id: true, name: true, sku: true, eurSalePrice: true } },
        } }),
        approvedChangeVersions(tx, change),
      ]);
      const row = rows.find((item) => item.id === change.rowId);
      const product = products.find((item) => item.id === change.productId);
      const variant = change.variantId ? product?.variants.find((item) => item.id === change.variantId) : null;
      if (!row || !product || (change.variantId && !variant) || row.status !== 'PENDING' ||
        versions.row !== change.rowVersion || versions.product !== change.productVersion ||
        (variant && versions.variant !== change.variantVersion)) return { assigned: 0, failure: null };
      const currentSku = variant ? variant.sku : product.sku;
      const currentEur = (variant ? variant.eurSalePrice : product.eurSalePrice)?.toFixed(2) ?? '';
      if ((currentSku ?? '') !== change.oldSku || currentEur !== change.oldEur ||
        importSku(row.sku) !== change.newSku || row.normalizedSku !== normalizeSku(change.newSku) ||
        !change.newSku || (change.verifyPrice && row.eurPrice?.toFixed(2) !== change.newEur) ||
        !hasVerifiedWorkbookSource(row.source) || (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku))) {
        return { assigned: 0, failure: null };
      }
      if (rows.some((other) => other.id !== row.id && other.status === 'PENDING' && other.normalizedSku === row.normalizedSku)) {
        return { assigned: 0, failure: null };
      }
      const competingRows = rows.filter((other) => other.id !== row.id && other.status === 'PENDING' &&
        other.matchProductId === change.productId && other.matchVariantId === change.variantId);
      const approvals = await loadMatchApprovals(tx, [row.id, ...competingRows.map((item) => item.id)]);
      const identities = createIdentityIndex(products);
      const identity = resolveApprovedIdentity(row, identities, approvals.get(row.id));
      if (!identity || identity.productId !== change.productId || identity.variantId !== change.variantId) return { assigned: 0, failure: null };
      if (competingRows.some((other) => {
        const match = resolveApprovedIdentity(other, identities, approvals.get(other.id));
        return match?.productId === change.productId && match.variantId === change.variantId;
      })) return { assigned: 0, failure: null };
      const key = normalizeSku(change.newSku);
      if (products.some((item) => (item.id !== product.id || Boolean(variant)) && normalizeSku(item.sku) === key ||
        item.variants.some((other) => other.id !== variant?.id && other.sku && normalizeSku(other.sku) === key))) {
        return { assigned: 0, failure: null };
      }
      const claim = await tx.catalogImportRow.updateMany({ where: { id: row.id, updatedAt: row.updatedAt }, data: { updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) } });
      if (claim.count !== 1) throw new Error('Excel kaydı başka bir işlemle değiştirildi.');
      const updated = variant
        ? await tx.productVariant.updateMany({ where: { id: variant.id, productId: product.id, sku: currentSku }, data: { sku: change.newSku } })
        : await tx.product.updateMany({ where: { id: product.id, sku: product.sku }, data: { sku: change.newSku } });
      if (updated.count !== 1) throw new Error('Katalog kaydı başka bir işlemle değiştirildi.');
      if (change.verifyPrice) {
        const updatedProduct = await tx.product.findUniqueOrThrow({ where: { id: product.id }, include: { variants: { where: { id: variant?.id ?? '' } } } });
        const updatedRow = await tx.catalogImportRow.findUniqueOrThrow({ where: { id: row.id } });
        const updatedVariant = variant ? updatedProduct.variants[0] : null;
        const priceResult = await applyEurPricesInTx(tx, actorId, [{
          productId: product.id, variantId: variant?.id ?? null, sku: change.newSku,
          expectedPrice: change.oldEur || null, productUpdatedAt: updatedProduct.updatedAt.toISOString(),
          price: change.newEur, rowId: row.id, rowUpdatedAt: updatedRow.updatedAt.toISOString(),
          ...(updatedVariant ? { variantPrice: updatedVariant.price, variantSalePrice: updatedVariant.salePrice } : {}),
        }], 'EXCEL', { importId, runId });
        if (priceResult.updated !== 1) throw new Error('Onaylanan EUR fiyatı uygulanamadı; SKU değişikliği geri alındı.');
      }
      const saved = await approvedChangeVersions(tx, change);
      const version = variant ? saved.variant : saved.product;
      const rowVersion = saved.row;
      if (!version || !rowVersion) throw new Error('Kaydedilen sürüm doğrulanamadı.');
      await tx.auditLog.create({ data: {
        userId: actorId, action: 'catalog_sku_assigned', entity: variant ? 'ProductVariant' : 'Product', entityId: variant?.id ?? product.id,
        metadata: JSON.stringify({ importId, rowId: row.id, productId: product.id, variantId: variant?.id ?? null,
          oldSku: currentSku, newSku: change.newSku, version, rowVersion, via: 'approved_identity', runId }),
      } });
      return { assigned: 1, failure: null };
    }, SKU_TRANSACTION);
  } catch (error) {
    return { assigned: 0, failure: error instanceof Error ? error.message : 'SKU ataması tamamlanamadı.' };
  }
}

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
export async function applySafeSkuSuggestions(client: PrismaClient, actorId: string, importId: string, limit = SKU_STEP_SIZE, options: { allowed?: Set<string>; expectedSku?: Map<string, string>; expectedNewSku?: Map<string, string>; expectedEur?: Map<string, string>; expectedNewEur?: Map<string, string>; expectedProduct?: Map<string, string>; expectedProductVersion?: Map<string, string>; expectedRowVersion?: Map<string, string>; runId?: string } = {}): Promise<SkuSuggestionBatchResult> {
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
      if (!batch.length) return { assigned: 0, remaining: 0, failure: null };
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
      return { assigned: batch.length, remaining: all.length - batch.length, failure: null };
    }, SKU_TRANSACTION);
  } catch (error) {
    return { assigned: 0, remaining: -1, failure: error instanceof Error ? error.message : 'SKU ataması tamamlanamadı.' };
  }
}

export type EurSkipReason =
  | 'not_pending' | 'no_match' | 'no_price' | 'price_issue' | 'name_mismatch' | 'duplicate_in_file' | 'catalog_duplicate'
  | 'source_mismatch' | 'sku_mismatch' | 'invalid_sku' | 'category_mismatch' | 'shared_target' | 'unchanged' | 'unit_mismatch';

export const EUR_SKIP_LABELS: Record<EurSkipReason, string> = {
  not_pending: 'Bekleyen değil',
  no_match: 'Katalogla eşleşmemiş',
  no_price: 'Excel fiyatı yok',
  price_issue: 'Fiyat sorunu (geçersiz, bayat veya okunamıyor)',
  name_mismatch: 'Excel adı katalogdaki ürünle uyuşmuyor',
  duplicate_in_file: 'Dosyada yinelenen SKU',
  catalog_duplicate: 'SKU katalogda birden fazla kayıtta',
  source_mismatch: 'Taslak fiyatı Excel toplam değerinden farklı',
  sku_mismatch: 'Excel SKU’su katalog SKU’suyla aynı değil',
  invalid_sku: 'Excel SKU değeri geçersiz',
  category_mismatch: 'Excel kategori bilgisi katalogla uyuşmuyor',
  shared_target: 'Aynı ürün veya varyantı birden fazla satır hedefliyor',
  unchanged: 'EUR fiyatı zaten aynı',
  unit_mismatch: 'Excel birimi katalog satış birimiyle uyuşmuyor',
};

export type ReadyEurRow = EurPriceInput & { rowId: string; rowUpdatedAt: string; name: string };

export async function loadEurRowData(db: Db, importId: string) {
  const [rows, products] = await Promise.all([
    db.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } }),
    db.product.findMany({ include: { variants: true, category: { include: { parent: true } }, brand: { select: { name: true } } } }),
  ]);
  const approvals = await loadMatchApprovals(db, rows.map((row) => row.id));
  return { rows, products, approvals };
}

export function selectReadyEurRowsFromData(
  { rows, products, approvals }: Awaited<ReturnType<typeof loadEurRowData>>,
  identities: IdentityIndex = createIdentityIndex(products),
  resolved?: Map<string, ReturnType<typeof resolveApprovedIdentity>>,
) {
  const productById = new Map(products.map((product) => [product.id, product]));
  const skipped: Array<{ rowId: string; sku: string; reason: EurSkipReason }> = [];
  const candidates: ReadyEurRow[] = [];
  for (const row of rows) {
    const skip = (reason: EurSkipReason) => skipped.push({ rowId: row.id, sku: row.sku, reason });
    if (row.status !== 'PENDING') { skip('not_pending'); continue; }
    if (!row.eurPrice) { skip('no_price'); continue; }
    const manualPrice = hasVerifiedWorkbookSource(row.source) && hasApprovedManualPrice(row, approvals.get(row.id));
    if (!manualPrice && hasBlockingPriceIssue(row.issues)) { skip('price_issue'); continue; }
    const product = row.matchProductId ? productById.get(row.matchProductId) : undefined;
    if (!product) { skip('no_match'); continue; }
    const variant = row.matchVariantId ? product.variants.find((item) => item.id === row.matchVariantId) : null;
    if (row.matchVariantId && !variant) { skip('no_match'); continue; }
    const sku = variant ? variant.sku : product.sku;
    if (!(resolved ? resolved.get(row.id) : resolveApprovedIdentity(row, identities, approvals.get(row.id)))) { skip('no_match'); continue; }
    if (!manualPrice && !excelSourceMatchesPrice(row)) { skip('source_mismatch'); continue; }
    if (!workbookUnitMatches(row.source, product.unit)) { skip('unit_mismatch'); continue; }
    const current = variant ? variant.eurSalePrice : product.eurSalePrice;
    if (current?.equals(row.eurPrice)) { skip('unchanged'); continue; }
    candidates.push({
      productId: product.id, variantId: variant?.id ?? null, sku: sku ?? '', expectedPrice: current?.toFixed(2) ?? null,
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

export async function selectReadyEurRows(db: Db, importId: string) {
  return selectReadyEurRowsFromData(await loadEurRowData(db, importId));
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
export async function applyReadyEurPrices(client: PrismaClient, actorId: string, importId: string, limit = EUR_STEP_SIZE, options: { allowed?: Set<string>; expectedEur?: Map<string, string>; expectedNewEur?: Map<string, string>; expectedProduct?: Map<string, string>; expectedVariant?: Map<string, string>; expectedNewSku?: Map<string, string>; expectedProductVersion?: Map<string, string>; expectedVariantVersion?: Map<string, string>; expectedRowVersion?: Map<string, string>; runId?: string } = {}): Promise<EurApplyStepResult> {
  const selected = await selectReadyEurRows(client, importId);
  const versions = options.expectedProductVersion ? await catalogVersions(client, importId) : null;
  // Only approved rows, and only while the stored EUR price is still the one the preview showed ('' = none).
  const ready = selected.ready.filter((item) => (!options.allowed || options.allowed.has(item.rowId)) && (!options.expectedEur || options.expectedEur.get(item.rowId) === (item.expectedPrice ?? '')) && (!options.expectedNewEur || options.expectedNewEur.get(item.rowId) === item.price) && (!options.expectedProduct || options.expectedProduct.get(item.rowId) === item.productId) && (!options.expectedVariant || options.expectedVariant.get(item.rowId) === (item.variantId ?? '')) && (!options.expectedNewSku || options.expectedNewSku.get(item.rowId) === item.sku) && (!options.expectedRowVersion || options.expectedRowVersion.get(item.rowId) === versions?.rows.get(item.rowId)) && (!options.expectedProductVersion || options.expectedProductVersion.get(item.rowId) === versions?.products.get(item.productId)) && (!item.variantId || !options.expectedVariantVersion || options.expectedVariantVersion.get(item.rowId) === versions?.variants.get(item.variantId)));
  const step = takeStep(ready, limit);
  if (!step.length) return { applied: 0, remaining: 0, batchId: null, failure: null };
  try {
    const result = await applyEurPrices(client, actorId, step.map((item) => ({ ...toInput(item), expectedProductVersion: options.expectedProductVersion?.get(item.rowId), expectedVariantVersion: item.variantId ? options.expectedVariantVersion?.get(item.rowId) : undefined, expectedRowVersion: options.expectedRowVersion?.get(item.rowId) })), 'EXCEL', { importId, ...(options.runId ? { runId: options.runId } : {}) });
    return { applied: result.updated, remaining: ready.length - step.length, batchId: result.batchId, failure: null };
  } catch (error) {
    return { applied: 0, remaining: -1, batchId: null as string | null, failure: error instanceof Error ? error.message : 'EUR fiyatları uygulanamadı.' };
  }
}
