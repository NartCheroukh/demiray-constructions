import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import { stageCatalogImport } from './catalog-import-staging';
import { matchCatalogRows } from './catalog-match';
import { buildImportPlan } from './catalog-plan';
import { finishImportRun, importPlanFingerprint, previewRollback, rollbackStep, runImportStep, runReportRows, startImportRun } from './catalog-run';
import { applyEurPrices } from './eur-pricing';
import { ISSUE, readCatalogWorkbook } from './catalog-workbook';

const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;

function connect() {
  const parsed = new URL(databaseUrl!);
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || !parsed.pathname.endsWith('_test')) throw new Error('Test database must be a dedicated loopback _test database.');
  return new PrismaClient({ datasources: { db: { url: databaseUrl } } });
}

type Spec = { sku: ExcelJS.CellValue; name: string | null; total: number | null; parts?: number[]; cat?: [string, string] };

async function buildFile(specs: Spec[], defaultCat: [string, string]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Fiyat');
  const header = Array<ExcelJS.CellValue>(14).fill(null); header[2] = 'ÜRÜN KODU'; header[3] = 'ÜRÜN ADI'; header[5] = '€ KUR'; header[13] = 'TOPLAM EUR'; sheet.addRow(header);
  for (const spec of specs) {
    const values = Array<ExcelJS.CellValue>(14).fill(null);
    const cat = spec.cat ?? defaultCat;
    values[0] = cat[0]; values[1] = cat[1]; values[2] = spec.sku; values[3] = spec.name; values[13] = spec.total;
    (spec.parts ?? (spec.total === null ? [] : [spec.total])).forEach((part, index) => { values[5 + index] = part; });
    sheet.addRow(values);
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function stage(client: PrismaClient, productIds: string[], file: Buffer, actorId: string, name: string) {
  const rows = await readCatalogWorkbook(file);
  const catalog = await client.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, sku: true, regularPrice: true, salePrice: true, currencyCode: true, eurSalePrice: true, category: { select: { name: true, parent: { select: { name: true } } } }, variants: { select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true } } },
  });
  return (await stageCatalogImport(client, { file, fileName: name, actorId, rows: matchCatalogRows(rows, catalog) })).id;
}

async function runAll(client: PrismaClient, userId: string, runId: string) {
  for (let guard = 0; guard < 3000; guard += 1) {
    const step = await runImportStep(client, userId, runId);
    if (!step.ok) throw new Error(step.message);
    if (step.finished) return;
  }
  throw new Error('run did not finish');
}

async function approvePlan(client: PrismaClient, userId: string, importId: string) {
  const { plan } = await buildImportPlan(client, importId);
  return startImportRun(client, userId, importId, importPlanFingerprint(plan), true);
}

test('approved fuzzy and manual identities apply independent fields by ID and roll back safely', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `identity-user-${s}`;
  const ids: string[] = [];
  let importId = '';
  let categoryId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Kategori ${s}`, slug: `identity-${s}` } });
    categoryId = category.id;
    const make = async (label: string, sku: string) => {
      const product = await client.product.create({ data: { name: `${label} ${s}`, slug: `identity-${ids.length}-${s}`, sku, regularPrice: 10, categoryId } });
      ids.push(product.id);
      return product;
    };
    const one = await make('KIRICI MATKAP', `ONE-${s}`);
    const two = await make('AKULU DELICI', `TWO-${s}`);
    const conflict = await make('HASSAS TESTERE', `OWN-${s}`);
    const owner = await make('BASKA ALETLER', `TAKEN-${s}`);
    const blank = await make('ELEKTRIKLI KESICI', `BLANK-${s}`);
    const differentCategory = await make('HIDROLIK POMPA', `CAT-${s}`);
    const manual = await make('MANUEL HEDEF', `MANUAL-${s}`);
    const dimensions = await make('METAL BORU', `PIPE-${s}`);
    const pipeVariant = await client.productVariant.create({ data: { productId: dimensions.id, name: '10 MM', sku: `PIPE10-${s}` } });
    const ambiguous1 = await make('BENZER URUN', `AMB1-${s}`);
    const ambiguous2 = await make('BENZER URUN', `AMB2-${s}`);
    const variantProduct = await make('VARYANT MALZEME', `VARP-${s}`);
    const variant = await client.productVariant.create({ data: { productId: variantProduct.id, name: '10 MM', sku: null } });
    const stale = await make('DIGER MAKINA', `STALE-${s}`);
    const file = await buildFile([
      { sku: one.sku, name: `KIRICII MATKAP ${s}`, total: 11 },
      { sku: 12345, name: `AKULLU DELICII ${s}`, total: 12 },
      { sku: owner.sku, name: conflict.name, total: 13 },
      { sku: '', name: blank.name, total: 14 },
      { sku: differentCategory.sku, name: differentCategory.name, total: 15, cat: ['Farklı', 'Kategori'] },
      { sku: manual.sku, name: `ELLE SECILEN ${s}`, total: 16 },
      { sku: `DIFF-${s}`, name: `METAL BORU ${s} 20 MM`, total: 17 },
      { sku: `AMB-${s}`, name: ambiguous1.name, total: 18 },
      { sku: `VAR-${s}`, name: `${variantProduct.name} 10 MM`, total: 19 },
      { sku: stale.sku, name: stale.name, total: 20 },
    ], [category.name, '']);
    importId = await stage(client, ids, file, userId, 'identity.xlsx');
    const rows = await client.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } });
    const manualRow = await client.catalogImportRow.update({ where: { id: rows[5].id }, data: { matchProductId: manual.id, matchVariantId: null } });
    await client.auditLog.create({ data: {
      userId, action: 'catalog_import_draft_updated', entity: 'CatalogImportRow', entityId: manualRow.id,
      metadata: JSON.stringify({ manualMatchApproved: true, after: { sku: manualRow.sku, name: manualRow.name, price: manualRow.eurPrice?.toString() ?? null, categoryId: manualRow.categoryId, productId: manual.id, variantId: null, status: manualRow.status } }),
    } });
    const { plan } = await buildImportPlan(client, importId);
    assert.equal(plan[0].productId, one.id); assert.equal(plan[0].matchType, 'fuzzy'); assert.equal(plan[0].canApplyPrice, true);
    assert.equal(plan[1].productId, two.id); assert.equal(plan[1].matchType, 'fuzzy'); assert.equal(plan[1].canApplySku, false); assert.equal(plan[1].canApplyPrice, true);
    assert.equal(plan[2].productId, conflict.id); assert.equal(plan[2].canApplySku, false); assert.equal(plan[2].canApplyPrice, true);
    assert.equal(plan[2].skuOld, conflict.sku); assert.equal(plan[2].skuProposed, owner.sku); assert.ok(plan[2].issues.length);
    assert.equal(plan[3].productId, blank.id); assert.equal(plan[3].canApplyPrice, true);
    assert.equal(plan[4].productId, differentCategory.id); assert.equal(plan[4].canApplyPrice, true);
    assert.equal(plan[5].productId, manual.id); assert.equal(plan[5].matchType, 'manual'); assert.equal(plan[5].canApplyPrice, true);
    assert.equal(plan[6].canApplyPrice, false);
    assert.equal(plan[7].canApplyPrice, false);
    assert.equal(plan[8].variantId, variant.id); assert.equal(plan[8].action, 'sku_and_price');
    assert.equal(plan[9].productId, stale.id);
    const run = await startImportRun(client, userId, importId, importPlanFingerprint(plan), true);
    await client.product.update({ where: { id: stale.id }, data: { name: `${stale.name} MODIFIED` } });
    await runAll(client, userId, run.runId);
    await finishImportRun(client, userId, run.runId);
    for (const [product, expected] of [[one, '11.00'], [two, '12.00'], [conflict, '13.00'], [blank, '14.00'], [differentCategory, '15.00'], [manual, '16.00']] as const) {
      assert.equal((await client.product.findUniqueOrThrow({ where: { id: product.id } })).eurSalePrice?.toFixed(2), expected);
    }
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: conflict.id } })).sku, conflict.sku);
    for (const product of [owner, dimensions, ambiguous1, ambiguous2, variantProduct, stale]) assert.equal((await client.product.findUniqueOrThrow({ where: { id: product.id } })).eurSalePrice, null);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: pipeVariant.id } })).eurSalePrice, null);
    const savedVariant = await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    assert.equal(savedVariant.sku, `VAR-${s}`); assert.equal(savedVariant.eurSalePrice?.toFixed(2), '19.00');
    const preview = await previewRollback(client, run.runId);
    assert.equal(preview.skip, 0);
    for (let i = 0; i < 10; i += 1) { const result = await rollbackStep(client, userId, run.runId); assert.equal(result.ok, true); if (!result.remaining) break; }
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).sku, null);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).eurSalePrice, null);
    for (const product of [one, two, conflict, blank, differentCategory, manual]) assert.equal((await client.product.findUniqueOrThrow({ where: { id: product.id } })).eurSalePrice, null);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: ids } } });
    if (categoryId) await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('independent price survives SKU and category warnings but competing price rows are blocked', { skip: !databaseUrl }, async () => {
  const client = connect();
  const suffix = randomUUID();
  const userId = `independent-user-${suffix}`;
  const imports: string[] = [];
  let productId = '';
  let categoryId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Gerçek ${suffix}`, slug: `independent-${suffix}` } });
    categoryId = category.id;
    const product = await client.product.create({ data: { name: `Ürün ${suffix}`, slug: `independent-product-${suffix}`, sku: `IND-${suffix}`, regularPrice: 20, categoryId } });
    productId = product.id;
    const workbook = await buildFile([
      { sku: product.sku, name: product.name, total: 10 },
      { sku: product.sku, name: `Başka ${suffix}`, total: 11 },
    ], ['Farklı', 'Kategori']);
    const importId = await stage(client, [productId], workbook, userId, 'independent.xlsx');
    imports.push(importId);
    const row = await client.catalogImportRow.findFirstOrThrow({ where: { importId, name: product.name } });
    await client.catalogImportRow.update({ where: { id: row.id }, data: { issues: [ISSUE.duplicateInFile, ISSUE.invalidSku] } });
    const plan = await buildImportPlan(client, importId);
    assert.equal(plan.plan.find((item) => item.rowId === row.id)?.action, 'price');
    assert.match(plan.plan.find((item) => item.rowId === row.id)!.detail, /Excel kategorisi/);
    const run = await approvePlan(client, userId, importId);
    await runAll(client, userId, run.runId);
    await finishImportRun(client, userId, run.runId);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).eurSalePrice?.toFixed(2), '10.00');
    const rollback = await rollbackStep(client, userId, run.runId);
    assert.equal(rollback.ok, true);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).eurSalePrice, null);

    const duplicateWorkbook = await buildFile([
      { sku: product.sku, name: product.name, total: 12 },
      { sku: product.sku, name: product.name, total: 13 },
    ], ['Farklı', 'Kategori']);
    const duplicateImport = await stage(client, [productId], duplicateWorkbook, userId, 'duplicate.xlsx');
    imports.push(duplicateImport);
    const duplicatePlan = await buildImportPlan(client, duplicateImport);
    assert.equal(duplicatePlan.plan.filter((item) => item.reasonCode === 'shared_target').length, 2);
    const duplicateRow = await client.catalogImportRow.findFirstOrThrow({ where: { importId: duplicateImport } });
    const current = await client.product.findUniqueOrThrow({ where: { id: productId } });
    await assert.rejects(applyEurPrices(client, userId, [{
      productId, variantId: null, sku: current.sku, expectedPrice: null, productUpdatedAt: current.updatedAt.toISOString(),
      price: duplicateRow.eurPrice!.toFixed(2), rowId: duplicateRow.id, rowUpdatedAt: duplicateRow.updatedAt.toISOString(),
    }], 'EXCEL'), /birden fazla Excel satırı/);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: { in: imports } } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    if (productId) await client.product.delete({ where: { id: productId } });
    if (categoryId) await client.category.delete({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('normalizes a safe SKU assignment and rolls it and its price back together', { skip: !databaseUrl }, async () => {
  const client = connect();
  const suffix = randomUUID();
  const userId = `normalized-user-${suffix}`;
  let importId = '';
  let productId = '';
  let categoryId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Kategori ${suffix}`, slug: `normalized-${suffix}` } });
    categoryId = category.id;
    const product = await client.product.create({ data: { name: `Ürün ${suffix}`, slug: `normalized-product-${suffix}`, sku: `OLD-${suffix}`, regularPrice: 20, categoryId } });
    productId = product.id;
    const file = await buildFile([{ sku: 'KM--130', name: product.name, total: 14 }], [`Kategori ${suffix}`, '']);
    importId = await stage(client, [productId], file, userId, 'normalized.xlsx');
    const plan = await buildImportPlan(client, importId);
    assert.equal(plan.plan[0].action, 'sku_and_price');
    assert.equal(plan.plan[0].skuNew, 'KM-130');
    const run = await approvePlan(client, userId, importId);
    await runAll(client, userId, run.runId);
    await finishImportRun(client, userId, run.runId);
    const updated = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(updated.sku, 'KM-130');
    assert.equal(updated.eurSalePrice?.toFixed(2), '14.00');
    assert.equal((await previewRollback(client, run.runId)).revert, 2);
    assert.equal((await rollbackStep(client, userId, run.runId)).ok, true);
    const restored = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(restored.sku, product.sku);
    assert.equal(restored.eurSalePrice, null);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    if (productId) await client.product.delete({ where: { id: productId } });
    if (categoryId) await client.category.delete({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('a SKU claimed after approval does not block the independently approved price', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `late-sku-user-${s}`;
  let importId = '';
  const ids: string[] = [];
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const product = await client.product.create({ data: { name: `KESME MAKINESI ${s}`, slug: `late-sku-${s}`, sku: `OLD-${s}`, regularPrice: 1 } });
    ids.push(product.id);
    const nextSku = `LATE-${s}`;
    importId = await stage(client, ids, await buildFile([{ sku: nextSku, name: product.name, total: 25 }], ['', '']), userId, 'late-sku.xlsx');
    const { plan } = await buildImportPlan(client, importId);
    assert.equal(plan[0].action, 'sku_and_price');
    const run = await startImportRun(client, userId, importId, importPlanFingerprint(plan), true);
    const owner = await client.product.create({ data: { name: `SAHIP ${s}`, slug: `late-owner-${s}`, sku: nextSku, regularPrice: 1 } });
    ids.push(owner.id);
    await runAll(client, userId, run.runId);
    const result = await finishImportRun(client, userId, run.runId);
    const updated = await client.product.findUniqueOrThrow({ where: { id: product.id } });
    assert.equal(updated.sku, product.sku);
    assert.equal(updated.eurSalePrice?.toFixed(2), '25.00');
    assert.match(result.results[0].now, /Kısmi: yalnızca fiyat uygulandı/);
    assert.equal((await rollbackStep(client, userId, run.runId)).ok, true);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: product.id } })).eurSalePrice, null);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: ids } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('approved product SKU change preserves a sibling variant plan', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `related-user-${s}`;
  let importId = '';
  let productId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const product = await client.product.create({ data: { name: `TAKIM MAKINESI ${s}`, slug: `related-${s}`, sku: `OLD-${s}`, regularPrice: 1 } });
    productId = product.id;
    const variant = await client.productVariant.create({ data: { productId, name: '10 MM', sku: null } });
    const file = await buildFile([
      { sku: `PRODUCT-${s}`, name: product.name, total: 25 },
      { sku: `VARIANT-${s}`, name: `${product.name} 10 MM`, total: 26 },
    ], ['', '']);
    importId = await stage(client, [productId], file, userId, 'related.xlsx');
    const { plan } = await buildImportPlan(client, importId);
    assert.deepEqual(plan.map((row) => row.action), ['sku_and_price', 'sku_and_price']);
    const run = await startImportRun(client, userId, importId, importPlanFingerprint(plan), true);
    await runAll(client, userId, run.runId);
    await finishImportRun(client, userId, run.runId);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).eurSalePrice?.toFixed(2), '25.00');
    const updated = await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    assert.equal(updated.sku, `VARIANT-${s}`); assert.equal(updated.eurSalePrice?.toFixed(2), '26.00');
    assert.equal((await previewRollback(client, run.runId)).skip, 0);
    assert.equal((await rollbackStep(client, userId, run.runId)).ok, true);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).sku, product.sku);
    const restored = await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    assert.equal(restored.sku, null); assert.equal(restored.eurSalePrice, null);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    if (productId) await client.product.deleteMany({ where: { id: productId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('approved run: plan, conflicts, concurrency, connection loss, idempotency, report and rollback', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `run-user-${s}`;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const importIds: string[] = [];
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const parent = await client.category.create({ data: { name: `Ana ${s}`, slug: `ana-${s}` } });
    const child = await client.category.create({ data: { name: `Alt ${s}`, slug: `alt-${s}`, parentId: parent.id } });
    const other = await client.category.create({ data: { name: `Diger ${s}`, slug: `diger-${s}` } });
    categoryIds.push(child.id, other.id, parent.id);
    const make = async (name: string, sku: string, categoryId = child.id) => {
      const product = await client.product.create({ data: { name, slug: `${name}-${sku}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), sku, regularPrice: 11, salePrice: 9, currencyCode: 'TRY', categoryId, stockQuantity: 4 } });
      productIds.push(product.id);
      return product;
    };
    const alfa = await make(`Alfa ${s}`, `Alfa ${s}`);
    const beta = await make(`Beta ${s}`, `Beta ${s}`);
    const delta = await make(`Delta ${s}`, `Delta ${s}`);
    await make(`Cift ${s}`, `Cift A ${s}`); await make(`Cift ${s}`, `Cift B ${s}`);
    const gamma = await make(`Gamma ${s}`, `ZZ-${(parseInt(s, 16) % 90000) + 10000}`);
    await make(`Stale ${s}`, `Stale ${s}`); await make(`Neg ${s}`, `Neg ${s}`);
    const katli = await make(`Katli ${s}`, `Katli ${s}`, other.id);
    const clash = await make(`Diger ${s}`, `CLASH-${s}`);
    const pa = await make(`Pa ${s}`, `SHARED-${s}`);
    const pb = await make(`Pb ${s}`, `PB ${s}`);
    const pv = await make(`Varyant ${s}`, `PV ${s}`);
    const v1 = await client.productVariant.create({ data: { productId: pv.id, name: 'Mavi', sku: `VR-${s}-1`, price: 5 } });
    const v2 = await client.productVariant.create({ data: { productId: pv.id, name: 'Kirmizi', sku: `VR-${s}-2` } });
    await client.productVariant.create({ data: { productId: pb.id, name: 'Ortak', sku: `SHARED-${s}` } });

    const cat: [string, string] = [`Ana ${s}`, `Alt ${s}`];
    const file = await buildFile([
      { sku: `T1-${s}`, name: `Alfa ${s}`, total: 10 }, { sku: `T2-${s}`, name: `Beta ${s}`, total: 20 }, { sku: `T3-${s}`, name: `Delta ${s}`, total: null },
      { sku: `T4-${s}`, name: `Cift ${s}`, total: 5 }, { sku: `T5-${s}`, name: `Gamma ${s}`, total: 6 },
      { sku: `VR-${s}-1`, name: `Varyant ${s} Mavi`, total: 30 }, { sku: `VR-${s}-2`, name: `Varyant ${s} Kirmizi`, total: 31 },
      { sku: `CLASH-${s}`, name: `Tamamen Baska ${s}`, total: 3 }, { sku: `SHARED-${s}`, name: `Ortak ${s}`, total: 2 },
      { sku: `D1-${s}`, name: `Dup ${s}`, total: 1 }, { sku: `D1-${s}`, name: `Dup ${s}`, total: 1 },
      { sku: `T11-${s}`, name: `Stale ${s}`, total: 9, parts: [1, 1] }, { sku: `TNEG-${s}`, name: `Neg ${s}`, total: -3 },
      { sku: `T12-${s}`, name: `Yok Urun ${s}`, total: 4 }, { sku: `T13-${s}`, name: null, total: 4 },
      { sku: `KAT-${s}`, name: `Katli ${s}`, total: 8 },
    ], cat);
    const importId = await stage(client, productIds, file, userId, `run-${s}.xlsx`);
    importIds.push(importId);

    const { plan, counts } = await buildImportPlan(client, importId);
    const by = (sku: string) => plan.find((row) => row.sku === sku)!;
    assert.deepEqual(counts, { sku_and_price: 4, sku: 3, price: 2, unchanged: 0, review: 6, new: 1 });
    assert.equal(by(`T1-${s}`).action, 'sku_and_price');
    assert.equal(by(`T3-${s}`).action, 'sku');
    assert.equal(by(`VR-${s}-1`).action, 'price');
    assert.equal(by(`T4-${s}`).reasonCode, 'ambiguous_name');
    assert.equal(by(`T5-${s}`).action, 'sku_and_price');
    assert.equal(by(`T5-${s}`).skuOld, gamma.sku);
    assert.equal(by(`KAT-${s}`).action, 'sku_and_price');
    assert.equal(by(`KAT-${s}`).productId, katli.id);
    assert.equal(by(`CLASH-${s}`).reasonCode, 'sku_conflict');
    assert.equal(by(`CLASH-${s}`).conflicts.length, 1);
    assert.equal(by(`SHARED-${s}`).reasonCode, 'sku_multi_owner');
    assert.equal(by(`SHARED-${s}`).conflicts.length, 2);
    assert.equal(plan.filter((row) => row.reasonCode === 'duplicate_in_file').length, 2);
    assert.equal(by(`T11-${s}`).action, 'sku');
    assert.match(by(`T11-${s}`).detail, /uyuşmuyor/);
    assert.equal(by(`TNEG-${s}`).action, 'sku');
    assert.match(by(`TNEG-${s}`).detail, /geçersiz/);
    assert.equal(by(`T12-${s}`).action, 'new');
    assert.equal(by(`T13-${s}`).reasonCode, 'name_missing');

    const snapshot = async () => JSON.stringify(await client.product.findMany({ where: { id: { in: productIds } }, orderBy: { id: 'asc' }, select: { id: true, name: true, regularPrice: true, salePrice: true, currencyCode: true, stockQuantity: true, categoryId: true, isActive: true } }));
    const before = await snapshot();
    const historyBefore = await client.priceHistory.count({ where: { productId: { in: productIds } } });
    assert.equal(await client.product.count({ where: { id: { in: productIds }, eurSalePrice: { not: null } } }), 0);

    const fingerprint = importPlanFingerprint(plan);
    await client.product.update({ where: { id: beta.id }, data: { name: `Beta Changed ${s}` } });
    await assert.rejects(startImportRun(client, userId, importId, fingerprint, true), /Önizleme değişti/);
    await client.product.update({ where: { id: beta.id }, data: { name: `Beta ${s}` } });
    await assert.rejects(startImportRun(client, userId, importId, importPlanFingerprint((await buildImportPlan(client, importId)).plan), false), /ayrı onay/);

    // Approval freezes the plan; nothing has changed yet.
    const { runId } = await approvePlan(client, userId, importId);
    assert.equal(await snapshot(), before);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: alfa.id } })).sku, `Alfa ${s}`);
    // A record changes after approval: Beta is renamed, so its approved SKU/price must be skipped.
    await client.product.update({ where: { id: beta.id }, data: { name: `Beta Renamed ${s}` } });

    // Connection loss in the middle of a step: nothing is applied and a retry succeeds.
    let drop = true;
    const flaky = new Proxy(client, { get(target, prop) {
      if (prop === '$transaction' && drop) { drop = false; return async () => { throw new Error('connection terminated unexpectedly'); }; }
      const value = (target as never)[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } }) as PrismaClient;
    const lost = await runImportStep(flaky, userId, runId);
    assert.equal(lost.ok, false);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: alfa.id } })).sku, `Alfa ${s}`);

    // Apply the SKU independently; a later price failure must not undo it.
    await runImportStep(client, userId, runId);
    await runImportStep(client, userId, runId);
    await runImportStep(client, userId, runId);
    const failingHistory = new Proxy(client, { get(target, prop) {
      if (prop === '$transaction') return (callback: (tx: unknown) => unknown, options: object) => target.$transaction(async (tx) => callback(new Proxy(tx, { get(inner, key) {
        if (key === 'priceHistory') return new Proxy(inner.priceHistory, { get(delegate, method) {
          if (method === 'create') return async () => { throw new Error('injected price history failure'); };
          return Reflect.get(delegate, method);
        } });
        return Reflect.get(inner, key);
      } })), options);
      const value = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    } }) as PrismaClient;
    let failed = await runImportStep(failingHistory, userId, runId);
    for (let guard = 0; failed.ok && !failed.finished && guard < 20; guard += 1) failed = await runImportStep(failingHistory, userId, runId);
    assert.equal(failed.ok, false);
    assert.match(failed.message, /injected price history failure/);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: alfa.id } })).sku, `T1-${s}`);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: alfa.id } })).eurSalePrice, null);
    assert.equal(await client.priceHistory.count({ where: { productId: alfa.id } }), 0);

    // Two simultaneous submissions never double-apply.
    await Promise.allSettled([runImportStep(client, userId, runId), runImportStep(client, userId, runId)]);
    for (let guard = 0; guard < 20; guard += 1) {
      const step = await runImportStep(client, userId, runId);
      if (step.finished) break;
    }
    const after = await client.product.findMany({ where: { id: { in: productIds } }, select: { id: true, sku: true, eurSalePrice: true } });
    const sku = (id: string) => after.find((item) => item.id === id)!.sku;
    const eur = (id: string) => after.find((item) => item.id === id)!.eurSalePrice?.toFixed(2) ?? null;
    assert.equal(sku(alfa.id), `T1-${s}`); assert.equal(eur(alfa.id), '10.00');
    assert.equal(sku(delta.id), `T3-${s}`); assert.equal(eur(delta.id), null);
    assert.equal(sku(gamma.id), `T5-${s}`); assert.equal(eur(gamma.id), '6.00');
    assert.equal(sku(beta.id), `Beta ${s}`); assert.equal(eur(beta.id), null);
    assert.equal(sku(clash.id), `CLASH-${s}`); assert.equal(sku(pa.id), `SHARED-${s}`);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: v1.id } })).eurSalePrice?.toFixed(2), '30.00');
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: v2.id } })).eurSalePrice?.toFixed(2), '31.00');
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: v1.id } })).price, 5);
    assert.equal(eur(katli.id), '8.00');
    assert.equal(after.filter((item) => item.eurSalePrice).length, 3);
    assert.equal(await snapshot(), before.replace(`"name":"Beta ${s}"`, `"name":"Beta Renamed ${s}"`));
    assert.equal(await client.priceHistory.count({ where: { productId: { in: productIds } } }) - historyBefore, 5);

    const finished = await finishImportRun(client, userId, runId);
    assert.deepEqual(finished.counts, { Uygulandı: 8, 'Çakışma / inceleme': 7, 'Eşleşme bulunamadı': 1 });
    assert.deepEqual((await finishImportRun(client, userId, runId)).counts, finished.counts);
    const report = await runReportRows(client, runId);
    assert.equal(report!.length, 16);
    assert.equal(report!.find((row) => row.sku === `CLASH-${s}`)!.outcome, 'Çakışma / inceleme');

    // Re-running the same approved run or a fresh run of the same file changes nothing.
    assert.equal((await runImportStep(client, userId, runId)).finished, true);
    const again = await approvePlan(client, userId, importId);
    assert.equal(again.counts.sku + again.counts.sku_and_price + again.counts.price, 0);
    assert.equal(await client.priceHistory.count({ where: { productId: { in: productIds } } }) - historyBefore, 5);

    // Rollback preserves later edits: Alfa's price is changed manually after the run.
    const alfaNow = await client.product.findUniqueOrThrow({ where: { id: alfa.id } });
    await applyEurPrices(client, userId, [{ productId: alfa.id, variantId: null, sku: alfaNow.sku, expectedPrice: '10.00', productUpdatedAt: alfaNow.updatedAt.toISOString(), price: '99.00' }], 'MANUAL');
    const alfaEdited = await client.product.findUniqueOrThrow({ where: { id: alfa.id } });
    await applyEurPrices(client, userId, [{ productId: alfa.id, variantId: null, sku: alfaEdited.sku, expectedPrice: '99.00', productUpdatedAt: alfaEdited.updatedAt.toISOString(), price: '10.00' }], 'MANUAL');
    await client.$executeRaw`UPDATE "ProductVariant" SET "eurSalePrice" = 32 WHERE id = ${v1.id}`;
    await client.$executeRaw`UPDATE "ProductVariant" SET "eurSalePrice" = 30 WHERE id = ${v1.id}`;
    const preview = await previewRollback(client, runId);
    assert.deepEqual({ revert: preview.revert, skip: preview.skip }, { revert: 8, skip: 3 });
    for (let guard = 0; guard < 10; guard += 1) { const step = await rollbackStep(client, userId, runId); assert.equal(step.ok, true); if (step.remaining <= 0) break; }
    const reverted = await client.product.findMany({ where: { id: { in: productIds } }, select: { id: true, sku: true, eurSalePrice: true } });
    assert.equal(reverted.find((item) => item.id === alfa.id)!.sku, `T1-${s}`);
    assert.equal(reverted.find((item) => item.id === alfa.id)!.eurSalePrice?.toFixed(2), '10.00');
    assert.equal(reverted.find((item) => item.id === delta.id)!.sku, `Delta ${s}`);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: v1.id } })).eurSalePrice?.toFixed(2), '30.00');
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: v2.id } })).eurSalePrice, null);
    assert.equal(await client.priceHistory.count({ where: { source: 'ROLLBACK', productId: { in: productIds } } }), 3);
    const noop = await rollbackStep(client, userId, runId);
    assert.deepEqual({ done: noop.done, remaining: noop.remaining }, { done: 0, remaining: 0 });
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: alfa.id } })).regularPrice, 11);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: { in: importIds } } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.category.deleteMany({ where: { id: { in: categoryIds } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('preserves a concurrent price change between separate SKU and price steps', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `independent-user-${s}`;
  let productId = '';
  let categoryId = '';
  let importId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Kategori ${s}`, slug: `independent-${s}` } });
    categoryId = category.id;
    const product = await client.product.create({ data: { name: `Urun ${s}`, slug: `independent-${s}`, sku: `Urun ${s}`, regularPrice: 3, categoryId } });
    productId = product.id;
    const file = await buildFile([{ sku: `NEW-${s}`, name: product.name, total: 10 }], [category.name, category.name]);
    importId = await stage(client, [productId], file, userId, 'independent.xlsx');
    const { plan } = await buildImportPlan(client, importId);
    assert.equal(plan[0].action, 'sku_and_price');
    const { runId } = await startImportRun(client, userId, importId, importPlanFingerprint(plan), true);
    assert.equal((await runImportStep(client, userId, runId)).done, 1);
    await client.product.update({ where: { id: productId }, data: { eurSalePrice: '17.00' } });
    assert.equal((await runImportStep(client, userId, runId)).finished, true);
    const updated = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(updated.sku, `NEW-${s}`);
    assert.equal(updated.eurSalePrice?.toFixed(2), '17.00');
    const report = await finishImportRun(client, userId, runId);
    assert.equal(report.results[0].outcome, 'Atlandı');
    assert.match(report.results[0].now, /Kısmi: yalnızca SKU uygulandı/);
    assert.equal(await client.priceHistory.count({ where: { productId } }), 0);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: productId } });
    await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('combined SKU and EUR price are rolled back together', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `combined-user-${s}`;
  let importId = '';
  let productId = '';
  let categoryId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Kategori ${s}`, slug: `combined-${s}` } });
    categoryId = category.id;
    const product = await client.product.create({ data: { name: `Urun ${s}`, slug: `combined-${s}`, sku: `Urun ${s}`, regularPrice: 42, currencyCode: 'TRY', categoryId } });
    productId = product.id;
    const file = await buildFile([{ sku: `COM-${s}`, name: product.name, total: 14 }], [category.name, category.name]);
    importId = await stage(client, [productId], file, userId, `combined-${s}.xlsx`);
    const { runId } = await approvePlan(client, userId, importId);
    await runAll(client, userId, runId);
    await finishImportRun(client, userId, runId);
    const changed = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(changed.sku, `COM-${s}`);
    assert.equal(changed.eurSalePrice?.toFixed(2), '14.00');
    const preview = await previewRollback(client, runId);
    assert.equal(preview.revert, 2);
    const reverted = await rollbackStep(client, userId, runId);
    assert.equal(reverted.ok, true);
    assert.equal(reverted.done, 2);
    const result = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(result.sku, product.sku);
    assert.equal(result.eurSalePrice, null);
    assert.equal(result.regularPrice, 42);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: productId } });
    await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('direct database edits after approval block affected rows without blocking a safe row', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `version-user-${s}`;
  let importId = '';
  let categoryId = '';
  const productIds: string[] = [];
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const category = await client.category.create({ data: { name: `Kategori ${s}`, slug: `version-${s}` } });
    categoryId = category.id;
    const product = await client.product.create({ data: { name: `Varyant ${s}`, slug: `version-v-${s}`, sku: `PV-${s}`, regularPrice: 10, currencyCode: 'TRY', categoryId } });
    const other = await client.product.create({ data: { name: `Diger ${s}`, slug: `version-p-${s}`, sku: `PP-${s}`, regularPrice: 10, currencyCode: 'TRY', categoryId } });
    const stagedProduct = await client.product.create({ data: { name: `Taslak ${s}`, slug: `version-r-${s}`, sku: `PR-${s}`, regularPrice: 10, currencyCode: 'TRY', categoryId } });
    productIds.push(product.id, other.id, stagedProduct.id);
    const variant = await client.productVariant.create({ data: { productId: product.id, name: 'Mavi', sku: `VV-${s}` } });
    const file = await buildFile([{ sku: variant.sku!, name: `${product.name} Mavi`, total: 14 }, { sku: other.sku, name: other.name, total: 15 }, { sku: stagedProduct.sku, name: stagedProduct.name, total: 16 }], [category.name, category.name]);
    importId = await stage(client, productIds, file, userId, `version-${s}.xlsx`);
    const { runId } = await approvePlan(client, userId, importId);
    await client.$executeRaw`UPDATE "ProductVariant" SET "eurSalePrice" = 1 WHERE id = ${variant.id}`;
    await client.$executeRaw`UPDATE "ProductVariant" SET "eurSalePrice" = NULL WHERE id = ${variant.id}`;
    const stagedRow = await client.catalogImportRow.findFirstOrThrow({ where: { importId, sku: stagedProduct.sku } });
    await client.$executeRaw`UPDATE "CatalogImportRow" SET sku = sku WHERE id = ${stagedRow.id}`;
    await runAll(client, userId, runId);
    const report = await finishImportRun(client, userId, runId);
    assert.equal(report.counts.Uygulandı, 1);
    assert.equal(report.counts.Atlandı, 2);
    assert.equal(report.results.filter((row) => row.outcome === 'Atlandı' && row.now.includes('sürümü değişti')).length, 2);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).eurSalePrice, null);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: other.id } })).eurSalePrice?.toFixed(2), '15.00');
    assert.equal((await rollbackStep(client, userId, runId)).ok, true);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('manual price before the import is shown for approval; a manual change after approval is protected', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `man-user-${s}`;
  const productIds: string[] = [];
  const importIds: string[] = [];
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const make = async (name: string, sku: string) => { const p = await client.product.create({ data: { name, slug: `${name}-${s}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), sku, regularPrice: 3, currencyCode: 'TRY', eurSalePrice: '7.00' } }); productIds.push(p.id); return p; };
    const zed = await make(`Zed ${s}`, `ZED-${s}`);
    const yan = await make(`Yan ${s}`, `YAN-${s}`);
    const file = await buildFile([{ sku: `ZED-${s}`, name: `Zed ${s}`, total: 8 }, { sku: `YAN-${s}`, name: `Yan ${s}`, total: 8 }], ['', '']);
    const importId = await stage(client, productIds, file, userId, `man-${s}.xlsx`);
    importIds.push(importId);
    const { plan } = await buildImportPlan(client, importId);
    assert.deepEqual(plan.map((row) => [row.action, row.eurOld, row.eurNew]), [['price', '7.00', '8.00'], ['price', '7.00', '8.00']]);
    const { runId } = await approvePlan(client, userId, importId);
    const current = await client.product.findUniqueOrThrow({ where: { id: yan.id } });
    await applyEurPrices(client, userId, [{ productId: yan.id, variantId: null, sku: current.sku, expectedPrice: '7.00', productUpdatedAt: current.updatedAt.toISOString(), price: '8.00' }], 'MANUAL');
    await runAll(client, userId, runId);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: zed.id } })).eurSalePrice?.toFixed(2), '8.00');
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: yan.id } })).eurSalePrice?.toFixed(2), '8.00');
    assert.equal((await finishImportRun(client, userId, runId)).counts['Atlandı'], 1);
    assert.equal(await client.priceHistory.count({ where: { productId: zed.id } }), 1);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: { in: importIds } } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('processes a 520-row workbook in small steps and ignores a second upload of the same file', { skip: !databaseUrl }, async () => {
  const client = connect();
  const s = randomUUID().slice(0, 8).toUpperCase();
  const userId = `big-user-${s}`;
  const productIds: string[] = [];
  const importIds: string[] = [];
  let categoryId = '';
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    categoryId = (await client.category.create({ data: { name: `Toplu ${s}`, slug: `toplu-${s}` } })).id;
    const names = Array.from({ length: 520 }, (_, index) => `Urun ${s} ${index}`);
    await client.product.createMany({ data: names.map((name, index) => ({ id: `big-${s}-${index}`, name, slug: `big-${s}-${index}`.toLowerCase(), sku: name, regularPrice: 5, currencyCode: 'TRY' as const, categoryId })) });
    productIds.push(...names.map((_, index) => `big-${s}-${index}`));
    const file = await buildFile(names.map((name, index) => ({ sku: `B-${s}-${index}`, name, total: 10 + index })), [`Toplu ${s}`, `Toplu ${s}`]);
    const importId = await stage(client, productIds, file, userId, `big-${s}.xlsx`);
    importIds.push(importId);
    const again = await stage(client, productIds, file, userId, `big-${s}.xlsx`);
    assert.equal(again, importId);
    const { runId, counts } = await approvePlan(client, userId, importId);
    assert.equal(counts.sku_and_price, 520);
    await runAll(client, userId, runId);
    assert.deepEqual((await finishImportRun(client, userId, runId)).counts, { Uygulandı: 520 });
    assert.equal(await client.product.count({ where: { id: { in: productIds }, eurSalePrice: { not: null }, sku: { startsWith: `B-${s}-` }, regularPrice: 5 } }), 520);
    assert.equal(await client.priceHistory.count({ where: { productId: { in: productIds }, source: 'EXCEL' } }), 520);
    assert.equal(await client.auditLog.count({ where: { userId, action: 'catalog_sku_assigned' } }), 520);
    const second = await approvePlan(client, userId, importId);
    assert.equal(second.counts.sku_and_price + second.counts.sku + second.counts.price, 0);
    assert.equal(second.counts.unchanged, 520);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: { in: importIds } } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    if (categoryId) await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});
