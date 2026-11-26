import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Prisma, PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import { applyEurPrices, type EurPriceInput } from './eur-pricing';
import { getEurSalePrice } from './sale-currency';
import { stageCatalogImport } from './catalog-import-staging';
import { matchCatalogRows } from './catalog-match';
import { readCatalogWorkbook } from './catalog-workbook';

const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;

test('writes manual and workbook EUR prices atomically without changing legacy prices', { skip: !databaseUrl }, async () => {
  const parsed = new URL(databaseUrl!);
  if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || !parsed.pathname.endsWith('_test')) throw new Error('Test database must be a dedicated loopback _test database.');
  const client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const id = randomUUID();
  const userId = `eur-user-${id}`;
  const productId = `eur-product-${id}`;
  const secondId = `eur-second-${id}`;
  const inheritedId = `eur-inherited-${id}`;
  const sku = `EUR-${id}`;
  const variantSku = `EUR-V-${id}`;
  const batches: string[] = [];
  let importId: string | null = null;
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const product = await client.product.create({ data: { id: productId, slug: `eur-${id}`, name: 'Synthetic product', sku, currencyCode: 'TRY', regularPrice: 250, stockQuantity: 5 } });
    const second = await client.product.create({ data: { id: secondId, slug: `eur-second-${id}`, name: 'Synthetic second', sku: `SECOND-${id}`, currencyCode: 'TRY', regularPrice: 100 } });
    const variant = await client.productVariant.create({ data: { productId, name: 'Synthetic variant', sku: variantSku, price: 300, stock: 5 } });
    const manual: EurPriceInput = { productId, variantId: null, sku, expectedPrice: null, productUpdatedAt: product.updatedAt.toISOString(), price: '18.50' };
    const initial = await applyEurPrices(client, userId, [manual], 'MANUAL');
    if (initial.batchId) batches.push(initial.batchId);
    const saved = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(saved.eurSalePrice?.toFixed(2), '18.50');
    assert.equal(saved.regularPrice, 250);
    assert.equal(saved.currencyCode, 'TRY');
    assert.equal(getEurSalePrice(saved)?.toFixed(2), '18.50');
    assert.equal(getEurSalePrice(saved, variant), null);
    assert.equal(getEurSalePrice(saved)?.mul(3).toFixed(2), '55.50');

    const manual2: EurPriceInput = { productId: secondId, variantId: null, sku: second.sku, expectedPrice: null, productUpdatedAt: second.updatedAt.toISOString(), price: '9.99' };
    const variantInput: EurPriceInput = { productId, variantId: variant.id, sku: variantSku, expectedPrice: null, productUpdatedAt: saved.updatedAt.toISOString(), variantPrice: 300, variantSalePrice: null, price: '21.25' };
    const bulk = await applyEurPrices(client, userId, [variantInput, manual2], 'MANUAL');
    if (bulk.batchId) batches.push(bulk.batchId);
    assert.equal(bulk.updated, 2);
    const savedVariant = await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    assert.equal(savedVariant.price, 300);
    assert.equal(getEurSalePrice(saved, savedVariant)?.toFixed(2), '21.25');
    assert.equal(getEurSalePrice(saved, savedVariant)?.mul(2).toFixed(2), '42.50');
    await assert.rejects(() => applyEurPrices(client, userId, [variantInput], 'MANUAL'), /değiştirildi/);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Fiyat');
    const header = Array<ExcelJS.CellValue>(15).fill(null); header[2] = 'ÜRÜN KODU'; header[3] = 'ÜRÜN ADI'; header[5] = 'TL FİYAT'; header[6] = '€ KUR'; header[14] = 'TOPLAM'; sheet.addRow(header);
    const priced = Array<ExcelJS.CellValue>(15).fill(null); priced[2] = sku; priced[3] = 'Synthetic product'; priced[14] = { formula: '20+2.35', result: 22.35 }; sheet.addRow(priced);
    const empty = Array<ExcelJS.CellValue>(15).fill(null); empty[2] = second.sku; empty[3] = 'Synthetic second'; sheet.addRow(empty);
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsedRows = await readCatalogWorkbook(file);
    const catalog = [
      { id: productId, name: saved.name, sku, regularPrice: 250, salePrice: null, currencyCode: 'TRY', category: null, variants: [{ id: variant.id, name: variant.name, sku: variantSku, price: 300, salePrice: null }] },
      { id: secondId, name: second.name, sku: second.sku, regularPrice: 100, salePrice: null, currencyCode: 'TRY', category: null, variants: [] },
    ];
    const matched = matchCatalogRows(parsedRows, catalog);
    const staged = await stageCatalogImport(client, { file, fileName: 'synthetic.xlsx', actorId: userId, rows: matched });
    importId = staged.id;
    const stagedRows = await client.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } });
    const excelInput: EurPriceInput = { productId, variantId: null, sku, expectedPrice: '18.50', productUpdatedAt: saved.updatedAt.toISOString(), price: '22.35', rowId: stagedRows[0].id, rowUpdatedAt: stagedRows[0].updatedAt.toISOString() };
    const changedRow = await client.catalogImportRow.update({ where: { id: stagedRows[0].id }, data: { eurPrice: '22.36' } });
    await assert.rejects(() => applyEurPrices(client, userId, [{ ...excelInput, price: '22.36', rowUpdatedAt: changedRow.updatedAt.toISOString() }], 'EXCEL'), /N veya O sütunu/);
    const restoredRow = await client.catalogImportRow.update({ where: { id: stagedRows[0].id }, data: { eurPrice: '22.35' } });
    excelInput.rowUpdatedAt = restoredRow.updatedAt.toISOString();
    const excel = await applyEurPrices(client, userId, [excelInput], 'EXCEL');
    if (excel.batchId) batches.push(excel.batchId);
    const after = await client.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(after.eurSalePrice?.toFixed(2), '22.35');
    assert.equal(after.regularPrice, 250);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: secondId } })).eurSalePrice?.toFixed(2), '9.99');
    const history = await client.priceHistory.findFirstOrThrow({ where: { batchId: excel.batchId! } });
    assert.equal(history.oldEurPrice?.toFixed(2), '18.50');
    assert.equal(history.newEurPrice?.toFixed(2), '22.35');
    assert.equal(history.importId, importId);
    assert.equal(history.source, 'EXCEL');
    const retry = await stageCatalogImport(client, { file, fileName: 'synthetic.xlsx', actorId: userId, rows: matched });
    assert.equal(retry.id, importId);
    assert.equal(retry.reused, true);
    const refreshedRow = await client.catalogImportRow.findUniqueOrThrow({ where: { id: stagedRows[0].id } });
    const repeated = await applyEurPrices(client, userId, [{ ...excelInput, expectedPrice: '22.35', productUpdatedAt: after.updatedAt.toISOString(), rowUpdatedAt: refreshedRow.updatedAt.toISOString() }], 'EXCEL');
    assert.deepEqual(repeated, { updated: 0, batchId: null });
    assert.equal((await client.catalogImportRow.findUniqueOrThrow({ where: { id: refreshedRow.id } })).updatedAt.getTime(), refreshedRow.updatedAt.getTime());

    const secondCurrent = await client.product.findUniqueOrThrow({ where: { id: secondId } });
    await assert.rejects(() => applyEurPrices(client, userId, [
      { ...excelInput, expectedPrice: '22.35', productUpdatedAt: after.updatedAt.toISOString(), price: '30.00', rowId: undefined, rowUpdatedAt: undefined },
      { ...manual2, expectedPrice: '9.99', productUpdatedAt: secondCurrent.updatedAt.toISOString(), price: '-1' },
    ], 'MANUAL'));
    assert.ok((await client.product.findUniqueOrThrow({ where: { id: productId } })).eurSalePrice?.equals(new Prisma.Decimal('22.35')));
    await assert.rejects(() => applyEurPrices(client, userId, [{
      ...manual2, expectedPrice: '9.99', productUpdatedAt: secondCurrent.updatedAt.toISOString(), price: '1.00',
      rowId: stagedRows[1].id, rowUpdatedAt: stagedRows[1].updatedAt.toISOString(),
    }], 'EXCEL'), /Excel eşleşmesi veya fiyatı geçersiz/);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: secondId } })).eurSalePrice?.toFixed(2), '9.99');
    const parallel = await Promise.allSettled([
      applyEurPrices(client, userId, [{ ...manual, expectedPrice: '22.35', productUpdatedAt: after.updatedAt.toISOString(), price: '23.00' }], 'MANUAL'),
      applyEurPrices(client, userId, [{ ...manual, expectedPrice: '22.35', productUpdatedAt: after.updatedAt.toISOString(), price: '24.00' }], 'MANUAL'),
    ]);
    assert.equal(parallel.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(parallel.filter((result) => result.status === 'rejected').length, 1);
    for (const result of parallel) if (result.status === 'fulfilled' && result.value.batchId) batches.push(result.value.batchId);

    const inheritedProduct = await client.product.create({ data: {
      id: inheritedId, slug: `eur-inherited-${id}`, name: 'Synthetic inherited price',
      sku: `INHERITED-${id}`, currencyCode: 'EUR', regularPrice: 40, eurSalePrice: '18.50',
    } });
    const inheritedVariant = await client.productVariant.create({ data: {
      productId: inheritedId, name: 'Synthetic inherited variant', sku: `INHERITED-V-${id}`,
    } });
    const inheritedInput: EurPriceInput = {
      productId: inheritedId, variantId: inheritedVariant.id, sku: inheritedVariant.sku!,
      expectedPrice: null, productUpdatedAt: inheritedProduct.updatedAt.toISOString(),
      variantPrice: null, variantSalePrice: null, price: '21.00',
    };
    const inheritedResult = await applyEurPrices(client, userId, [inheritedInput], 'MANUAL');
    if (inheritedResult.batchId) batches.push(inheritedResult.batchId);
    const inheritedHistory = await client.priceHistory.findFirstOrThrow({ where: { batchId: inheritedResult.batchId! } });
    assert.equal(inheritedHistory.oldEurPrice, null);
    assert.equal(inheritedHistory.oldEffectiveEurPrice, null);
    assert.equal(inheritedHistory.oldCurrency, null);
    await client.productVariant.update({ where: { id: inheritedVariant.id }, data: { price: 42 } });
    await assert.rejects(() => applyEurPrices(client, userId, [
      { ...inheritedInput, expectedPrice: '21.00', price: '25.00' },
      { ...manual2, expectedPrice: '9.99', productUpdatedAt: secondCurrent.updatedAt.toISOString(), price: '12.00' },
    ], 'MANUAL'), /Varyant fiyatı değiştirildi/);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: inheritedVariant.id } })).eurSalePrice?.toFixed(2), '21.00');
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: secondId } })).eurSalePrice?.toFixed(2), '9.99');
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { batchId: { in: batches } } });
    await client.product.deleteMany({ where: { id: { in: [productId, secondId, inheritedId] } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});
