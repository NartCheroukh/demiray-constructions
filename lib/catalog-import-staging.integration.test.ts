import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import { matchCatalogRows } from './catalog-match';
import { stageCatalogImport } from './catalog-import-staging';
import { ISSUE, readCatalogWorkbook, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { applyCatalogSkus } from './catalog-sku-apply';

const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;

test('stages workbooks idempotently and assigns product and variant SKUs atomically', { skip: !databaseUrl }, async () => {
  const parsed = new URL(databaseUrl!);
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || !parsed.pathname.endsWith('_test')) {
    throw new Error('CATALOG_TEST_DATABASE_URL must point to a dedicated loopback database ending in _test.');
  }
  const client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const suffix = randomUUID();
  const userId = `test-user-${suffix}`;
  const productId = `test-product-${suffix}`;
  const sku = `TEST-${suffix}`;
  let batchId: string | undefined;
  let olderBatchId: string | undefined;
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    await client.product.create({ data: { id: productId, name: 'Test Product', slug: `test-${suffix}`, sku, regularPrice: 42, currencyCode: 'TRY' } });
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Fiyat');
    const header = Array<ExcelJS.CellValue>(14).fill(null);
    header[2] = 'ÜRÜN KODU'; header[3] = 'ÜRÜN ADI'; header[5] = '€ KUR'; header[13] = 'TOPLAM EUR';
    sheet.addRow(header);
    const first = Array<ExcelJS.CellValue>(14).fill(null);
    first[2] = sku; first[3] = 'Test Product'; first[13] = { formula: '5+0.73', result: 5.73 };
    const second = Array<ExcelJS.CellValue>(14).fill(null);
    second[2] = `MISSING-${suffix}`; second[3] = null;
    sheet.addRow(first); sheet.addRow(second);
    const file = Buffer.from(await book.xlsx.writeBuffer());
    const parsedRows = await readCatalogWorkbook(file);
    const catalog = [{ id: productId, name: 'Test Product', sku, regularPrice: 42, salePrice: null, currencyCode: 'TRY', category: null, variants: [] }];
    const rows = matchCatalogRows(parsedRows, catalog);
    const oldHash = createHash('sha256').update(WORKBOOK_VALIDATION_VERSION).update(file).digest('hex');
    olderBatchId = (await client.catalogImport.create({ data: { fileHash: oldHash, fileName: 'old.xlsx', actorId: userId } })).id;
    const uploads = await Promise.all([
      stageCatalogImport(client, { file, fileName: 'test.xlsx', actorId: userId, rows }),
      stageCatalogImport(client, { file, fileName: 'test.xlsx', actorId: userId, rows }),
    ]);
    batchId = uploads[0].id;
    assert.notEqual(batchId, olderBatchId);
    assert.equal(uploads[1].id, batchId);
    assert.deepEqual(uploads.map((upload) => upload.reused).sort(), [false, true]);
    const retry = await stageCatalogImport(client, { file, fileName: 'different-name.xlsx', actorId: userId, rows });
    assert.deepEqual(retry, { id: batchId, reused: true });
    const stored = await client.catalogImportRow.findMany({ where: { importId: batchId }, orderBy: { rowNumber: 'asc' } });
    assert.equal(stored.length, 2);
    assert.equal(stored[0].matchProductId, productId);
    assert.equal(stored[0].eurPrice?.toFixed(2), '5.73');
    assert.equal(stored[1].eurPrice, null);
    assert.ok(Array.isArray(stored[1].issues) && stored[1].issues.includes('Ürün adı eksik'));
    const product = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(product.regularPrice, 42);
    assert.equal(product.currencyCode, 'TRY');
    assert.equal(product.sku, sku);

    await client.product.update({ where: { id: productId }, data: { sku: `OLD-${suffix}` } });
    const staleDraft = await client.catalogImportRow.update({ where: { id: stored[0].id }, data: { issues: [ISSUE.staleTotal] } });
    const selection = [{ id: staleDraft.id, updatedAt: staleDraft.updatedAt.toISOString() }];
    assert.deepEqual(await applyCatalogSkus(client, userId, selection), { updated: 1 });
    const assigned = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(assigned.sku, sku);
    assert.equal(assigned.regularPrice, 42);
    assert.equal(assigned.currencyCode, 'TRY');
    const audit = await client.auditLog.findFirstOrThrow({ where: { userId, action: 'catalog_sku_assigned' } });
    assert.deepEqual(JSON.parse(audit.metadata!), { importId: batchId, rowId: stored[0].id, productId, variantId: null, oldSku: `OLD-${suffix}`, newSku: sku, via: 'manual' });
    await assert.rejects(() => applyCatalogSkus(client, userId, selection), /Taslak değiştirildi/);
    const refreshed = await client.catalogImportRow.findUniqueOrThrow({ where: { id: stored[0].id } });
    assert.deepEqual(await applyCatalogSkus(client, userId, [{ id: refreshed.id, updatedAt: refreshed.updatedAt.toISOString() }]), { updated: 0 });

    const rollbackSku = `ROLLBACK-${suffix}`;
    await client.product.update({ where: { id: productId }, data: { sku: rollbackSku } });
    await assert.rejects(() => applyCatalogSkus(client, userId, [
      { id: refreshed.id, updatedAt: refreshed.updatedAt.toISOString() },
      { id: stored[1].id, updatedAt: stored[1].updatedAt.toISOString() },
    ]), /eşleştirilmiş bir kayıt/);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).sku, rollbackSku);
    assert.equal(await client.auditLog.count({ where: { userId, action: 'catalog_sku_assigned' } }), 1);
    await applyCatalogSkus(client, userId, [{ id: refreshed.id, updatedAt: refreshed.updatedAt.toISOString() }]);

    const variant = await client.productVariant.create({ data: { productId, name: 'Test variant', sku: `VARIANT-OLD-${suffix}` } });
    const duplicate = await client.catalogImportRow.update({ where: { id: stored[1].id }, data: {
      sku, normalizedSku: sku.toLocaleUpperCase('tr-TR'), name: 'Test Product Test variant', matchProductId: productId, matchVariantId: variant.id,
    } });
    await assert.rejects(() => applyCatalogSkus(client, userId, [{ id: duplicate.id, updatedAt: duplicate.updatedAt.toISOString() }]), /yinelenen SKU/);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).sku, variant.sku);
    const correctedSku = `VARIANT-NEW-${suffix}`;
    const corrected = await client.catalogImportRow.update({ where: { id: duplicate.id }, data: { sku: correctedSku, normalizedSku: correctedSku.toLocaleUpperCase('tr-TR') } });
    await client.auditLog.create({ data: { userId, action: 'catalog_import_draft_updated', entity: 'CatalogImportRow', entityId: corrected.id, metadata: JSON.stringify({
      manualMatchApproved: true, after: { sku: corrected.sku, name: corrected.name, price: corrected.eurPrice?.toString() ?? null, categoryId: corrected.categoryId, productId, variantId: variant.id, status: corrected.status },
    }) } });
    assert.deepEqual(await applyCatalogSkus(client, userId, [{ id: corrected.id, updatedAt: corrected.updatedAt.toISOString() }]), { updated: 1 });
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).sku, correctedSku);

    await client.product.update({ where: { id: productId }, data: { sku: `CONCURRENT-${suffix}` } });
    const currentRow = await client.catalogImportRow.findUniqueOrThrow({ where: { id: stored[0].id } });
    const currentSelection = [{ id: currentRow.id, updatedAt: currentRow.updatedAt.toISOString() }];
    const concurrent = await Promise.allSettled([
      applyCatalogSkus(client, userId, currentSelection),
      applyCatalogSkus(client, userId, currentSelection),
    ]);
    assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(concurrent.filter((result) => result.status === 'rejected').length, 1);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: productId } })).sku, sku);
  } finally {
    if (batchId) await client.catalogImport.deleteMany({ where: { id: batchId } });
    if (olderBatchId) await client.catalogImport.deleteMany({ where: { id: olderBatchId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: productId } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});
