import { createHash, randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { applyApprovedSku, applyReadyEurPrices } from './catalog-bulk';
import { ACTIONABLE, ACTION_LABELS, buildImportPlan, type PlanAction, type PlanRow } from './catalog-plan';
import { normalizeSku } from './catalog-workbook';

const STARTED = 'catalog_import_run_started';
const FINISHED = 'catalog_import_run_finished';
const ROLLED_BACK = 'catalog_import_run_rollback';
const ERROR = 'catalog_import_run_error';

type Slim = { id: string; n: number; sku: string; name: string; a: PlanAction; rc: string; r: string; d: string; so: string; sn: string; eo: string; en: string; t: string; p?: string; v?: string; pv?: string; vv?: string; rv?: string; mt?: string; ms?: number | null; mr?: string };
export type Outcome = 'Uygulandı' | 'Değişmedi' | 'Atlandı' | 'Çakışma / inceleme' | 'Eşleşme bulunamadı';
export type RunResultRow = Slim & { outcome: Outcome; now: string };

const slim = (row: PlanRow): Slim => ({ id: row.rowId, n: row.rowNumber, sku: row.sku, name: row.name, a: row.action, rc: row.reasonCode, r: row.reason, d: row.detail, so: row.skuOld, sn: row.skuNew, eo: row.eurOld, en: row.eurNew, t: row.target, p: row.productId, v: row.variantId, pv: row.productVersion, vv: row.variantVersion, rv: row.rowVersion, mt: row.matchType, ms: row.matchScore, mr: row.matchReasons });

export function importPlanFingerprint(plan: PlanRow[]) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

export class ImportPlanChangedError extends Error {}

async function loadRun(client: PrismaClient, runId: string) {
  const logs = await client.auditLog.findMany({ where: { action: { in: [STARTED, FINISHED, ROLLED_BACK] }, metadata: { contains: runId } }, orderBy: { createdAt: 'asc' } });
  const parse = (action: string) => logs.filter((log) => log.action === action).map((log) => ({ log, data: JSON.parse(log.metadata ?? '{}') })).filter((item) => item.data.runId === runId);
  const started = parse(STARTED)[0];
  return { started: started?.data as { runId: string; importId: string; rows: Slim[] } | undefined, startedAt: started?.log.createdAt, finished: parse(FINISHED)[0]?.data as { results: RunResultRow[]; counts: Record<string, number>; errors: string[] } | undefined, rollbacks: parse(ROLLED_BACK).map((item) => item.data) };
}

/** Freezes the approved plan. Nothing is changed in the catalog yet. */
export async function startImportRun(client: PrismaClient, actorId: string, importId: string, approvedFingerprint: string, replaceExistingSku: boolean) {
  const { plan, counts } = await buildImportPlan(client, importId);
  if (importPlanFingerprint(plan) !== approvedFingerprint) throw new ImportPlanChangedError('Önizleme değişti; yeniden analiz edip onaylayın.');
  if (!replaceExistingSku && plan.some((row) => (row.action === 'sku' || row.action === 'sku_and_price') && row.skuOld)) {
    throw new ImportPlanChangedError('Dolu SKU alanlarının değiştirilmesi için ayrı onay gereklidir.');
  }
  const runId = randomUUID();
  await client.auditLog.create({ data: { userId: actorId, action: STARTED, entity: 'CatalogImport', entityId: importId, metadata: JSON.stringify({ runId, importId, counts, rows: plan.map(slim) }) } });
  return { runId, counts };
}

/** Applies bounded steps of an approved run, revalidating each independent SKU and price change. */
export async function runImportStep(client: PrismaClient, actorId: string, runId: string) {
  const { started, finished } = await loadRun(client, runId);
  if (!started) return { ok: false, done: 0, finished: false, message: 'İşlem kaydı bulunamadı.' };
  if (finished) return { ok: true, done: 0, finished: true, message: 'İşlem zaten tamamlandı.' };
  const combinedRows = new Set(started.rows.filter((row) => row.a === 'sku_and_price').map((row) => row.id));
  const priceRows = new Set(started.rows.filter((row) => row.a === 'price').map((row) => row.id));
  const expectedNewSku = new Map(started.rows.map((row) => [row.id, row.a === 'sku_and_price' ? row.so : row.sn]));
  const expectedEur = new Map(started.rows.map((row) => [row.id, row.eo]));
  const expectedNewEur = new Map(started.rows.map((row) => [row.id, row.en]));
  const expectedProduct = new Map(started.rows.map((row) => [row.id, row.p ?? '']));
  const expectedVariant = new Map(started.rows.map((row) => [row.id, row.v ?? '']));
  const expectedProductVersion = new Map(started.rows.map((row) => [row.id, row.pv ?? '']));
  const expectedVariantVersion = new Map(started.rows.map((row) => [row.id, row.vv ?? '']));
  const expectedRowVersion = new Map(started.rows.map((row) => [row.id, row.rv ?? '']));
  const fail = async (message: string) => {
    await client.auditLog.create({ data: { userId: actorId, action: ERROR, entity: 'CatalogImport', entityId: started.importId, metadata: JSON.stringify({ runId, message }) } });
    return { ok: false, done: 0, finished: false, message };
  };
  const skuLogs = await client.auditLog.findMany({ where: { action: 'catalog_sku_assigned', metadata: { contains: runId } } });
  const completedSku = new Set<string>();
  const approvedById = new Map(started.rows.map((row) => [row.id, row]));
  for (const log of skuLogs) {
    const data = JSON.parse(log.metadata ?? '{}') as { runId?: string; rowId?: string; productId?: string; variantId?: string | null; version?: string; rowVersion?: string };
    const approved = data.rowId ? approvedById.get(data.rowId) : undefined;
    if (data.runId !== runId || !data.rowId || !approved || !data.version || !data.rowVersion ||
      data.productId !== approved.p || (data.variantId ?? '') !== (approved.v ?? '')) continue;
    completedSku.add(data.rowId);
    if (combinedRows.has(data.rowId)) expectedNewSku.set(data.rowId, approved.sn);
    if (data.variantId) expectedVariantVersion.set(data.rowId, data.version);
    else for (const related of started.rows) {
      if (related.p === approved.p && related.pv === approved.pv) expectedProductVersion.set(related.id, data.version);
    }
    expectedRowVersion.set(data.rowId, data.rowVersion);
  }
  for (const row of started.rows) {
    if ((row.a !== 'sku' && row.a !== 'sku_and_price') || completedSku.has(row.id) || !row.p || !row.pv || !row.rv) continue;
    const sku = await applyApprovedSku(client, actorId, started.importId, {
      rowId: row.id, productId: row.p, variantId: row.v || null, oldSku: row.so, newSku: row.sn,
      oldEur: row.eo, newEur: row.en, productVersion: expectedProductVersion.get(row.id) ?? '', variantVersion: expectedVariantVersion.get(row.id) ?? '', rowVersion: expectedRowVersion.get(row.id) ?? '',
      verifyPrice: row.a === 'sku_and_price',
    }, runId);
    if (sku.failure) return fail(sku.failure);
    if (sku.assigned) return { ok: true, done: 1, finished: false, message: 'SKU atandı; varsa EUR fiyatı ayrıca doğrulanacak.' };
  }
  const eurAllowed = new Set([...priceRows, ...combinedRows]);
  const eur = await applyReadyEurPrices(client, actorId, started.importId, undefined, { allowed: eurAllowed, expectedEur, expectedNewEur, expectedProduct, expectedVariant, expectedNewSku, expectedProductVersion, expectedVariantVersion, expectedRowVersion, runId });
  if (eur.failure) return fail(eur.failure);
  if (eur.applied > 0) return { ok: true, done: eur.applied, finished: false, message: `${eur.applied} EUR fiyatı uygulandı.` };
  if (eur.remaining > 0) return fail('Fiyat aktarımı ilerlemiyor; kalan kayıtlar çakışma nedeniyle atlandı.');
  return { ok: true, done: 0, finished: true, message: 'Tüm onaylı adımlar tamamlandı.' };
}

/** Compares the approved plan with the live catalog and stores the per-row outcome (idempotent). */
export async function finishImportRun(client: PrismaClient, actorId: string, runId: string) {
  const { started, finished } = await loadRun(client, runId);
  if (!started) throw new Error('İşlem kaydı bulunamadı.');
  if (finished) return finished;
  const { plan } = await buildImportPlan(client, started.importId);
  const now = new Map(plan.map((row) => [row.rowId, row]));
  const skuLogs = await client.auditLog.findMany({ where: { action: 'catalog_sku_assigned', metadata: { contains: runId } } });
  const skuApplied = new Set(skuLogs.flatMap((log) => {
    const data = JSON.parse(log.metadata ?? '{}') as { runId?: string; rowId?: string };
    return data.runId === runId && data.rowId ? [data.rowId] : [];
  }));
  const batches = (await client.priceUpdateBatch.findMany({ where: { filtersJson: { contains: runId } } }))
    .filter((batch) => {
      const data = JSON.parse(batch.filtersJson) as { runId?: string; source?: string };
      return data.runId === runId && data.source === 'EXCEL';
    });
  const history = await client.priceHistory.findMany({ where: { batchId: { in: batches.map((batch) => batch.batchId) }, field: 'eurSalePrice' }, select: { productId: true, variantId: true } });
  const priceApplied = new Set(history.map((entry) => `${entry.productId}:${entry.variantId ?? ''}`));
  const errors = (await client.auditLog.findMany({ where: { action: ERROR, metadata: { contains: runId } } })).map((log) => String(JSON.parse(log.metadata ?? '{}').message ?? ''));
  const results: RunResultRow[] = started.rows.map((row) => {
    const live = now.get(row.id);
    const planned = ACTIONABLE.includes(row.a);
    let outcome: Outcome;
    const skuDone = row.a !== 'sku' && row.a !== 'sku_and_price' || skuApplied.has(row.id);
    const priceDone = row.a !== 'price' && row.a !== 'sku_and_price' || Boolean(row.p && priceApplied.has(`${row.p}:${row.v ?? ''}`));
    if (planned) outcome = skuDone && priceDone ? 'Uygulandı' : live?.action === 'review' ? 'Çakışma / inceleme' : 'Atlandı';
    else outcome = row.a === 'review' ? 'Çakışma / inceleme' : row.a === 'new' ? 'Eşleşme bulunamadı' : 'Değişmedi';
    const partial = row.a === 'sku_and_price' && skuDone !== priceDone ? (skuDone ? 'Kısmi: yalnızca SKU uygulandı.' : 'Kısmi: yalnızca fiyat uygulandı.') : '';
    const versionChanged = planned && !(skuDone && priceDone) && live &&
      (!row.pv || !row.rv || row.pv !== live.productVersion || row.rv !== live.rowVersion || (row.v && row.vv !== live.variantVersion));
    return { ...row, outcome, now: [partial, versionChanged ? 'Kayıt sürümü değişti veya doğrulanamadı; yeni önizleme gerekli.' : '', planned && live && live.action !== 'unchanged' ? `${ACTION_LABELS[live.action]}${live.reason ? `: ${live.reason}` : ''}${live.detail ? ` (${live.detail})` : ''}` : ''].filter(Boolean).join(' ') };
  });
  const counts: Record<string, number> = {};
  for (const row of results) counts[row.outcome] = (counts[row.outcome] ?? 0) + 1;
  const data = { runId, importId: started.importId, results, counts, errors };
  await client.auditLog.create({ data: { userId: actorId, action: FINISHED, entity: 'CatalogImport', entityId: started.importId, metadata: JSON.stringify(data) } });
  return data;
}

export const RESULT_COLUMNS = ['excel_row', 'sku', 'name', 'planned_action', 'outcome', 'reason', 'detail', 'catalog_record', 'sku_before', 'sku_after', 'eur_before', 'eur_after', 'after_run'] as const;

export async function runReportRows(client: PrismaClient, runId: string) {
  const { finished } = await loadRun(client, runId);
  if (!finished) return null;
  return finished.results.map((row) => ({
    excel_row: String(row.n), sku: row.sku, name: row.name, planned_action: ACTION_LABELS[row.a], outcome: row.outcome, reason: row.r, detail: row.d, catalog_record: row.t,
    sku_before: row.so, sku_after: row.sn, eur_before: row.eo, eur_after: row.en, after_run: row.now,
  }));
}

export async function listImportRuns(client: PrismaClient) {
  const logs = await client.auditLog.findMany({ where: { action: FINISHED }, orderBy: { createdAt: 'desc' }, take: 20 });
  const items = [];
  for (const log of logs) {
    const data = JSON.parse(log.metadata ?? '{}') as { runId: string; importId: string; counts: Record<string, number> };
    const rollbacks = await client.auditLog.count({ where: { action: ROLLED_BACK, metadata: { contains: data.runId } } });
    items.push({ runId: data.runId, importId: data.importId, at: log.createdAt.toISOString(), counts: data.counts, rolledBack: rollbacks > 0 });
  }
  return items;
}

type RollbackItem = { kind: 'price' | 'sku'; status: 'revert' | 'skip'; label: string; from: string; to: string; reason: string; ref: Record<string, string | null> };

async function collectRollback(client: PrismaClient, runId: string) {
  const items: RollbackItem[] = [];
  const [productVersions, variantVersions, priceVersionLogs] = await Promise.all([
    client.$queryRaw<Array<{ id: string; version: string }>>`SELECT id, xmin::text AS version FROM "Product"`,
    client.$queryRaw<Array<{ id: string; version: string }>>`SELECT id, xmin::text AS version FROM "ProductVariant"`,
    client.auditLog.findMany({ where: { action: 'catalog_import_price_version', metadata: { contains: runId } } }),
  ]);
  const productVersionById = new Map(productVersions.map((item) => [item.id, item.version]));
  const variantVersionById = new Map(variantVersions.map((item) => [item.id, item.version]));
  const priceVersions = new Map<string, string>();
  const priceVersionsByRow = new Map<string, string>();
  for (const log of priceVersionLogs) {
    const data = JSON.parse(log.metadata ?? '{}') as { runId?: string; rowId?: string; productId?: string; variantId?: string | null; version?: string };
    if (data.runId === runId && data.productId && data.version) {
      priceVersions.set(`${data.productId}:${data.variantId ?? ''}`, data.version);
      if (data.rowId) priceVersionsByRow.set(data.rowId, data.version);
    }
  }
  const skuLogs = await client.auditLog.findMany({ where: { action: 'catalog_sku_assigned', metadata: { contains: runId } } });
  const skuEdits = await client.auditLog.findMany({
    where: { entity: { in: ['Product', 'ProductVariant'] }, entityId: { in: skuLogs.map((log) => log.entityId).filter((id): id is string => Boolean(id)) }, action: { in: ['product_updated', 'catalog_sku_assigned', 'catalog_sku_rolled_back'] } },
    select: { id: true, entityId: true, createdAt: true },
  });
  const products = await client.product.findMany({ select: { id: true, sku: true, name: true, eurSalePrice: true, variants: { select: { id: true, sku: true, name: true, eurSalePrice: true } } } });
  const used = new Map<string, number>();
  for (const product of products) {
    used.set(normalizeSku(product.sku), (used.get(normalizeSku(product.sku)) ?? 0) + 1);
    for (const variant of product.variants) if (variant.sku) used.set(normalizeSku(variant.sku), (used.get(normalizeSku(variant.sku)) ?? 0) + 1);
  }
  const productById = new Map(products.map((product) => [product.id, product]));
  for (const log of skuLogs) {
    const data = JSON.parse(log.metadata ?? '{}');
    if (data.runId !== runId || !data.productId) continue;
    const product = productById.get(data.productId);
    const variant = data.variantId ? product?.variants.find((item) => item.id === data.variantId) : null;
    const currentSku = data.variantId ? variant?.sku : product?.sku;
    const skuVersion = typeof data.version === 'string' ? data.version : null;
    const effectiveVersion = data.rowId ? priceVersionsByRow.get(data.rowId) ?? skuVersion : skuVersion;
    const base = { kind: 'sku' as const, label: product ? `${product.name}${variant ? ` · ${variant.name}` : ''}` : data.productId, from: data.newSku, to: data.oldSku ?? '(SKU yok)', ref: { productId: data.productId, variantId: data.variantId ?? null, rowId: data.rowId ?? null, oldSku: data.oldSku ?? null, newSku: data.newSku, logId: log.id, version: effectiveVersion } };
    if (!product || (data.variantId && !variant)) items.push({ ...base, status: 'skip', reason: 'Ürün veya varyant artık yok' });
    else if (!effectiveVersion || (data.variantId ? variantVersionById.get(data.variantId) : productVersionById.get(data.productId)) !== effectiveVersion) items.push({ ...base, status: 'skip', reason: 'Kayıt sürümü değişti veya doğrulanamıyor; korunuyor' });
    else if (currentSku !== data.newSku) items.push({ ...base, status: 'skip', reason: `SKU sonradan değişmiş (şimdi: ${currentSku}); korunuyor` });
    else if (skuEdits.some((edit) => edit.entityId === (data.variantId ?? data.productId) && edit.id !== log.id && edit.createdAt >= log.createdAt)) items.push({ ...base, status: 'skip', reason: 'Ürün veya SKU sonradan düzenlenmiş; korunuyor' });
    else if (data.oldSku && (used.get(normalizeSku(data.oldSku)) ?? 0) > 0) items.push({ ...base, status: 'skip', reason: 'Eski SKU başka bir kayıtta kullanılıyor' });
    else items.push({ ...base, status: 'revert', reason: '' });
  }
  const batches = (await client.priceUpdateBatch.findMany({ where: { filtersJson: { contains: runId } } })).filter((batch) => { try { return JSON.parse(batch.filtersJson).source === 'EXCEL'; } catch { return false; } });
  const history = await client.priceHistory.findMany({ where: { batchId: { in: batches.map((batch) => batch.batchId) }, field: 'eurSalePrice' }, orderBy: { createdAt: 'asc' } });
  const laterPrices = await client.priceHistory.findMany({
    where: { productId: { in: [...new Set(history.map((entry) => entry.productId))] }, field: 'eurSalePrice' },
    select: { id: true, productId: true, variantId: true, createdAt: true },
  });
  for (const entry of history) {
    const product = productById.get(entry.productId);
    const variant = entry.variantId ? product?.variants.find((item) => item.id === entry.variantId) : null;
    const current = entry.variantId ? variant?.eurSalePrice : product?.eurSalePrice;
    const label = product ? `${product.name}${variant ? ` · ${variant.name}` : ''}` : entry.productId;
    const version = priceVersions.get(`${entry.productId}:${entry.variantId ?? ''}`) ?? null;
    const base = { kind: 'price' as const, label, from: entry.newEurPrice?.toFixed(2) ?? '', to: entry.oldEurPrice?.toFixed(2) ?? '(EUR yok)', ref: { productId: entry.productId, variantId: entry.variantId, historyId: entry.id, version } };
    if (!product || (entry.variantId && !variant)) items.push({ ...base, status: 'skip', reason: 'Kayıt artık yok' });
    else if (!version || (entry.variantId ? variantVersionById.get(entry.variantId) : productVersionById.get(entry.productId)) !== version) items.push({ ...base, status: 'skip', reason: 'Kayıt sürümü değişti veya doğrulanamıyor; korunuyor' });
    else if (!current || !entry.newEurPrice || !current.equals(entry.newEurPrice)) items.push({ ...base, status: 'skip', reason: `EUR fiyatı sonradan değişmiş (şimdi: ${current?.toFixed(2) ?? 'yok'}); korunuyor` });
    else if (laterPrices.some((later) => later.id !== entry.id && later.productId === entry.productId && later.variantId === entry.variantId && later.createdAt >= entry.createdAt)) items.push({ ...base, status: 'skip', reason: 'EUR fiyatı sonradan düzenlenmiş; korunuyor' });
    else items.push({ ...base, status: 'revert', reason: '' });
  }
  const { started } = await loadRun(client, runId);
  for (const row of started?.rows.filter((entry) => entry.a === 'sku_and_price') ?? []) {
    const sku = items.find((item) => item.kind === 'sku' && item.ref.rowId === row.id);
    const price = items.find((item) => item.kind === 'price' && item.ref.productId === row.p && (item.ref.variantId ?? '') === (row.v ?? ''));
    if (!sku || !price) continue;
    if (sku.status === 'skip' || price.status === 'skip') {
      for (const item of [sku, price]) if (item) {
        item.status = 'skip';
        item.reason = 'Birlikte uygulanan SKU ve fiyatın ikisi de güvenli biçimde geri alınamıyor; kayıt korunuyor.';
      }
    }
  }
  return items;
}

export async function previewRollback(client: PrismaClient, runId: string) {
  const { started, finished } = await loadRun(client, runId);
  if (!started || !finished) throw new Error('Tamamlanmış bir işlem bulunamadı.');
  const items = await collectRollback(client, runId);
  return { items, revert: items.filter((item) => item.status === 'revert').length, skip: items.filter((item) => item.status === 'skip').length };
}

const ROLLBACK_STEP = 25;

/** Reverts one bounded group; each item is guarded by the value this run wrote, so later edits are never overwritten. */
export async function rollbackStep(client: PrismaClient, actorId: string, runId: string) {
  const { started, finished } = await loadRun(client, runId);
  if (!started || !finished) return { ok: false, done: 0, remaining: 0, message: 'Tamamlanmış bir işlem bulunamadı.' };
  const pending = (await collectRollback(client, runId)).filter((item) => item.status === 'revert');
  const step: RollbackItem[] = [];
  for (const item of pending) {
    if (step.includes(item)) continue;
    const combined = started.rows.find((row) => row.a === 'sku_and_price' && row.p === item.ref.productId && (row.v ?? '') === (item.ref.variantId ?? ''));
    const partner = combined && pending.find((other) => other !== item && other.ref.productId === item.ref.productId && (other.ref.variantId ?? '') === (item.ref.variantId ?? '') && other.kind !== item.kind);
    const group = partner ? [item, partner] : [item];
    if (step.length + group.length > ROLLBACK_STEP) break;
    step.push(...group);
  }
  if (!step.length) {
    if (!(await loadRun(client, runId)).rollbacks.length) await client.auditLog.create({ data: { userId: actorId, action: ROLLED_BACK, entity: 'CatalogImport', entityId: started.importId, metadata: JSON.stringify({ runId, at: new Date().toISOString() }) } });
    return { ok: true, done: 0, remaining: 0, message: 'Geri alınacak başka kayıt yok.' };
  }
  try {
    const done = await client.$transaction(async (tx) => {
      let count = 0;
      for (const item of step) {
        const versions = item.ref.variantId
          ? await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "ProductVariant" WHERE id = ${item.ref.variantId}`
          : await tx.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "Product" WHERE id = ${item.ref.productId}`;
        if (!item.ref.version || versions[0]?.version !== item.ref.version) throw new Error('Kayıt sürümü değişti; geri alma durduruldu, tekrar inceleyin.');
      }
      const prices = step.filter((item) => item.kind === 'price');
      const batchId = `EURRB-${randomUUID()}`;
      if (prices.length) await tx.priceUpdateBatch.create({ data: { batchId, actorId, field: 'eurSalePrice', operation: 'MANUAL', value: 0, rounding: 'NONE', filtersJson: JSON.stringify({ source: 'ROLLBACK', rollbackOf: runId }), productCount: 0, reason: 'Excel aktarımı geri alma' } });
      for (const item of prices) {
        const entry = await tx.priceHistory.findUniqueOrThrow({ where: { id: item.ref.historyId! } });
        const later = await tx.priceHistory.findFirst({ where: { productId: entry.productId, variantId: entry.variantId, field: 'eurSalePrice', createdAt: { gte: entry.createdAt }, id: { not: entry.id } }, select: { id: true } });
        if (later) throw new Error('Fiyat sonradan düzenlendi; geri alma durduruldu, tekrar inceleyin.');
        const guard = entry.newEurPrice!;
        const changed = entry.variantId
          ? await tx.productVariant.updateMany({ where: { id: entry.variantId, eurSalePrice: guard }, data: { eurSalePrice: entry.oldEurPrice } })
          : await tx.product.updateMany({ where: { id: entry.productId, eurSalePrice: guard }, data: { eurSalePrice: entry.oldEurPrice } });
        if (changed.count !== 1) throw new Error('Fiyat başka bir işlemle değiştirildi; geri alma durduruldu, tekrar deneyin.');
        await tx.priceHistory.create({ data: { productId: entry.productId, actorId, batchId, field: 'eurSalePrice', operation: 'MANUAL', variantId: entry.variantId, source: 'ROLLBACK', oldEurPrice: guard, newEurPrice: entry.oldEurPrice, oldCurrency: 'EUR', newCurrency: entry.oldEurPrice ? 'EUR' : entry.oldCurrency, reason: `Geri alma: ${runId}` } });
        count += 1;
      }
      if (prices.length) await tx.priceUpdateBatch.update({ where: { batchId }, data: { productCount: prices.length } });
      for (const item of step.filter((entry) => entry.kind === 'sku')) {
        const original = await tx.auditLog.findUniqueOrThrow({ where: { id: item.ref.logId! } });
        const later = await tx.auditLog.findFirst({ where: { entity: item.ref.variantId ? 'ProductVariant' : 'Product', entityId: item.ref.variantId ?? item.ref.productId!, action: { in: ['product_updated', 'catalog_sku_assigned', 'catalog_sku_rolled_back'] }, createdAt: { gte: original.createdAt }, id: { not: original.id } }, select: { id: true } });
        if (later) throw new Error('Ürün sonradan düzenlendi; geri alma durduruldu, tekrar inceleyin.');
        const [products, variants] = await Promise.all([
          tx.product.findMany({ select: { id: true, sku: true } }),
          tx.productVariant.findMany({ where: { sku: { not: null } }, select: { id: true, sku: true } }),
        ]);
        if (item.ref.oldSku && (products.some((product) => (Boolean(item.ref.variantId) || product.id !== item.ref.productId) && normalizeSku(product.sku) === normalizeSku(item.ref.oldSku!)) ||
          variants.some((variant) => variant.id !== item.ref.variantId && variant.sku && normalizeSku(variant.sku) === normalizeSku(item.ref.oldSku!)))) {
          throw new Error('Eski SKU başka bir kayıtta kullanılıyor; geri alma durduruldu.');
        }
        const changed = item.ref.variantId
          ? await tx.productVariant.updateMany({ where: { id: item.ref.variantId, productId: item.ref.productId!, sku: item.ref.newSku! }, data: { sku: item.ref.oldSku } })
          : await tx.product.updateMany({ where: { id: item.ref.productId!, sku: item.ref.newSku! }, data: { sku: item.ref.oldSku! } });
        if (changed.count !== 1) throw new Error('SKU başka bir işlemle değiştirildi; geri alma durduruldu, tekrar deneyin.');
        const originalData = JSON.parse(original.metadata ?? '{}') as { via?: string };
        if (item.ref.rowId && originalData.via === 'safe_suggestion') await tx.catalogImportRow.updateMany({ where: { id: item.ref.rowId, matchProductId: item.ref.productId! }, data: { matchProductId: null } });
        await tx.auditLog.create({ data: { userId: actorId, action: 'catalog_sku_rolled_back', entity: item.ref.variantId ? 'ProductVariant' : 'Product', entityId: item.ref.variantId ?? item.ref.productId!, metadata: JSON.stringify({ runId, oldSku: item.ref.newSku, newSku: item.ref.oldSku }) } });
        count += 1;
      }
      return count;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 });
    return { ok: true, done, remaining: pending.length - step.length, message: `${done} kayıt geri alındı.` };
  } catch (error) {
    return { ok: false, done: 0, remaining: -1, message: error instanceof Error ? error.message : 'Geri alma tamamlanamadı.' };
  }
}
