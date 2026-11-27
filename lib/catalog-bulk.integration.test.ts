import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { applyReadyEurPrices, applySafeSkuSuggestions, previewReadyEurPrices, previewSafeSkuSuggestions } from './catalog-bulk';
import { stageCatalogImport } from './catalog-import-staging';
import { matchCatalogRows } from './catalog-match';
import { applyEurPrices } from './eur-pricing';
import { normalizeSku, readCatalogWorkbook, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { connectCatalogTestDatabase } from './catalog-test-database';

const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;

test('bulk SKU suggestions and EUR prices change only verified rows and preserve everything else', { skip: !databaseUrl }, async () => {
  const client = await connectCatalogTestDatabase(databaseUrl!);
  const sfx = randomUUID().slice(0, 8).toUpperCase();
  const userId = `bulk-user-${sfx}`;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  let importId: string | null = null;
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const parent = await client.category.create({ data: { name: `Ana ${sfx}`, slug: `ana-${sfx}` } });
    const child = await client.category.create({ data: { name: `Alt ${sfx}`, slug: `alt-${sfx}`, parentId: parent.id } });
    categoryIds.push(child.id, parent.id);
    const make = async (name: string, sku: string, extra: Record<string, unknown> = {}) => {
      const created = await client.product.create({ data: { name, slug: `${name}-${sku}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), sku, regularPrice: 11, currencyCode: 'TRY', categoryId: child.id, stockQuantity: 3, ...extra } });
      productIds.push(created.id);
      return created;
    };
    const alfa = await make(`Alfa ${sfx}`, `Alfa ${sfx}`);
    const beta = await make(`Beta ${sfx}`, `Beta ${sfx}`, { regularPrice: 22 });
    const delta = await make(`Delta ${sfx}`, `Delta ${sfx}`);
    const stale = await make(`Stale ${sfx}`, `Stale ${sfx}`);
    await make(`Cift ${sfx}`, `Cift A ${sfx}`);
    await make(`Cift ${sfx}`, `Cift B ${sfx}`);
    const gamma = await make(`Gamma ${sfx}`, `ZZ-9${Math.floor(Math.random() * 1000)}`);
    const untouched = await make(`Untouched ${sfx}`, `UNT ${sfx}`, { regularPrice: 77, salePrice: 66 });
    const varProduct = await make(`Varyant ${sfx}`, `VP ${sfx}`);
    const variant = await client.productVariant.create({ data: { productId: varProduct.id, name: 'Mavi', sku: `VR-${sfx}-1`, price: 5, stock: 2 } });
    const conflictProduct = await make(`Konflikt ${sfx}`, `KF ${sfx}`);
    const conflictVariant = await client.productVariant.create({ data: { productId: conflictProduct.id, name: 'Placeholder', sku: `CF-${sfx}` } });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Fiyat');
    const header = Array<ExcelJS.CellValue>(14).fill(null); header[0] = 'KATEGORİ'; header[1] = 'GENEL ADI'; header[2] = 'ÜRÜN KODU'; header[3] = 'ÜRÜN ADI'; header[5] = '€ KUR'; header[13] = 'TOPLAM EUR'; sheet.addRow(header);
    const add = (sku: string, name: string, total: number | null, parts?: number[]) => {
      const values = Array<ExcelJS.CellValue>(14).fill(null);
      values[0] = `Ana ${sfx}`; values[1] = `Alt ${sfx}`; values[2] = sku; values[3] = name; values[13] = total;
      const components = parts ?? (total === null ? [] : [total]);
      if (components.length) for (let index = 0; index < Math.max(components.length, 6); index += 1) values[5 + index] = components[index] ?? 0;
      sheet.addRow(values);
    };
    add(`T1-${sfx}`, `Alfa ${sfx}`, 10);
    add(`T2-${sfx}`, `Beta ${sfx}`, 20);
    add(`T3-${sfx}`, `Delta ${sfx}`, null);
    add(`T4-${sfx}`, `Cift ${sfx}`, 5);
    add(`T5-${sfx}`, `Gamma ${sfx}`, 6);
    add(`VR-${sfx}-1`, `Varyant ${sfx} Mavi`, 30);
    add(`CF-${sfx}`, `Tamamen Baska ${sfx}`, 3);
    add(`T8-${sfx}`, `Stale ${sfx}`, 9, [1, 1]);
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    const rows = await readCatalogWorkbook(file);
    const catalog = await client.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, sku: true, regularPrice: true, salePrice: true, currencyCode: true, eurSalePrice: true, category: { select: { name: true, parent: { select: { name: true } } } }, variants: { select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true } } },
    });
    const matched = matchCatalogRows(rows, catalog);
    assert.equal(matched.find((row) => row.sku === `CF-${sfx}`)!.match, null);
    assert.ok(matched.find((row) => row.sku === `CF-${sfx}`)!.skuConflict);
    assert.equal(matched.find((row) => row.sku === `VR-${sfx}-1`)!.match?.variantId, variant.id);
    importId = (await stageCatalogImport(client, { file, fileName: `bulk-${sfx}.xlsx`, actorId: userId, rows: matched })).id;
    // Exercise the legacy suggestion API with unmatched drafts; upload now pre-matches unique identities.
    await client.catalogImportRow.updateMany({ where: { importId, sku: { in: [`T1-${sfx}`, `T2-${sfx}`, `T3-${sfx}`, `T5-${sfx}`, `T8-${sfx}`] } }, data: { matchProductId: null, matchVariantId: null } });

    const snapshot = async () => JSON.stringify((await client.product.findMany({ where: { id: { in: productIds } }, orderBy: { id: 'asc' }, select: { id: true, name: true, regularPrice: true, salePrice: true, currencyCode: true, stockQuantity: true, isActive: true, categoryId: true } })));
    const before = await snapshot();

    const skuPreview = await previewSafeSkuSuggestions(client, importId);
    assert.equal(skuPreview.safe, 5);
    assert.equal(skuPreview.reasons.ambiguous_name, 1);
    const skuResult = await applySafeSkuSuggestions(client, userId, importId);
    assert.deepEqual({ assigned: skuResult.assigned, remaining: skuResult.remaining, failure: skuResult.failure }, { assigned: 5, remaining: 0, failure: null });
    const skus = new Map((await client.product.findMany({ where: { id: { in: productIds } }, select: { id: true, sku: true } })).map((item) => [item.id, item.sku]));
    assert.equal(skus.get(alfa.id), `T1-${sfx}`);
    assert.equal(skus.get(beta.id), `T2-${sfx}`);
    assert.equal(skus.get(delta.id), `T3-${sfx}`);
    assert.equal(skus.get(stale.id), `T8-${sfx}`);
    assert.equal(skus.get(gamma.id), `T5-${sfx}`);
    assert.equal(skus.get(untouched.id), untouched.sku);
    assert.equal(await client.auditLog.count({ where: { userId, action: 'catalog_sku_assigned' } }), 5);
    assert.equal((await applySafeSkuSuggestions(client, userId, importId)).assigned, 0);

    const eurPreview = await previewReadyEurPrices(client, importId);
    assert.equal(eurPreview.ready, 4);
    assert.equal(eurPreview.reasons.no_price, 1);
    assert.equal(eurPreview.reasons.price_issue, 2);
    assert.equal(eurPreview.reasons.no_match, 1);
    const eurResult = await applyReadyEurPrices(client, userId, importId);
    assert.deepEqual({ applied: eurResult.applied, remaining: eurResult.remaining, failure: eurResult.failure }, { applied: 4, remaining: 0, failure: null });
    const price = async (id: string) => (await client.product.findUniqueOrThrow({ where: { id } })).eurSalePrice?.toFixed(2) ?? null;
    assert.equal(await price(alfa.id), '10.00');
    assert.equal(await price(beta.id), '20.00');
    assert.equal(await price(gamma.id), '6.00');
    for (const id of [delta.id, stale.id, untouched.id, varProduct.id, conflictProduct.id]) assert.equal(await price(id), null);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).eurSalePrice?.toFixed(2), '30.00');
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: conflictVariant.id } })).eurSalePrice, null);
    assert.equal(await client.priceHistory.count({ where: { actorId: userId, importId, source: 'EXCEL' } }), 4);
    assert.equal(await snapshot(), before);
    const repeat = await applyReadyEurPrices(client, userId, importId);
    assert.deepEqual({ applied: repeat.applied, remaining: repeat.remaining }, { applied: 0, remaining: 0 });

    // A hand-made wrong match must be rejected by the server even if the SKU strings agree.
    const conflictRow = await client.catalogImportRow.findFirstOrThrow({ where: { importId, sku: `CF-${sfx}` } });
    const tampered = await client.catalogImportRow.update({ where: { id: conflictRow.id }, data: { matchProductId: conflictProduct.id, matchVariantId: conflictVariant.id, issues: [] } });
    assert.equal((await previewReadyEurPrices(client, importId)).reasons.no_match, 2);
    const conflictCurrent = await client.product.findUniqueOrThrow({ where: { id: conflictProduct.id } });
    await assert.rejects(() => applyEurPrices(client, userId, [{
      productId: conflictProduct.id, variantId: conflictVariant.id, sku: conflictVariant.sku!, expectedPrice: null, productUpdatedAt: conflictCurrent.updatedAt.toISOString(),
      variantPrice: null, variantSalePrice: null, price: '3.00', rowId: tampered.id, rowUpdatedAt: tampered.updatedAt.toISOString(),
    }], 'EXCEL'), /ürün kimliği artık güvenilir değil/);
    assert.equal((await client.productVariant.findUniqueOrThrow({ where: { id: conflictVariant.id } })).eurSalePrice, null);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.auditLog.deleteMany({ where: { userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.category.deleteMany({ where: { id: { in: categoryIds } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});

test('applies more than 100 ready rows in groups that keep each product with its variants', { skip: !databaseUrl }, async () => {
  const client = await connectCatalogTestDatabase(databaseUrl!);
  const sfx = randomUUID().slice(0, 8).toUpperCase();
  const userId = `chunk-user-${sfx}`;
  const productIds: string[] = [];
  let importId: string | null = null;
  try {
    await client.user.create({ data: { id: userId, role: 'ADMIN' } });
    const importRow = await client.catalogImport.create({ data: { fileHash: `hash-${sfx}`, fileName: `chunk-${sfx}.xlsx`, actorId: userId } });
    importId = importRow.id;
    const sources = (value: number, sku: string, name: string) => [...Array.from({ length: 17 }, (_, index) => ({ value: index === 15 ? value : index === 2 ? sku : index === 3 ? name : null })), { value: WORKBOOK_VALIDATION_VERSION }];
    const data: Array<Record<string, unknown>> = [];
    let rowNumber = 2;
    const addRow = (sku: string, name: string, price: number, productId: string, variantId: string | null) => {
      data.push({ importId, rowNumber: rowNumber++, sku, normalizedSku: normalizeSku(sku), name, categoryLabel: '', generalName: '', eurPrice: price.toFixed(2), source: sources(price, sku, name), issues: [], suggestions: [], matchProductId: productId, matchVariantId: variantId });
    };
    const addProduct = async (index: number) => {
      const product = await client.product.create({ data: { name: `Parti ${sfx} ${index}`, slug: `parti-${sfx}-${index}`.toLowerCase(), sku: `CH-${sfx}-${index}`, regularPrice: 5, currencyCode: 'TRY' } });
      productIds.push(product.id);
      addRow(product.sku, product.name, 10 + index, product.id, null);
    };
    for (let index = 0; index < 10; index += 1) await addProduct(index);
    const grouped = await client.product.create({ data: { name: `Grup ${sfx}`, slug: `grup-${sfx}`.toLowerCase(), sku: `GR-${sfx}`, regularPrice: 5, currencyCode: 'TRY' } });
    productIds.push(grouped.id);
    addRow(grouped.sku, grouped.name, 200, grouped.id, null);
    for (const [index, label] of ['Kucuk', 'Orta', 'Buyuk'].entries()) {
      const variant = await client.productVariant.create({ data: { productId: grouped.id, name: label, sku: `GR-${sfx}-${index}`, price: 7 } });
      addRow(variant.sku!, `${grouped.name} ${label}`, 201 + index, grouped.id, variant.id);
    }
    for (let index = 10; index < 98; index += 1) await addProduct(index);
    await client.catalogImportRow.createMany({ data: data as never });

    // The production step size leaves the four-row product group intact.
    const readiness = await previewReadyEurPrices(client, importId);
    assert.equal(readiness.ready, 102, JSON.stringify(readiness));
    const first = await applyReadyEurPrices(client, userId, importId);
    assert.deepEqual({ applied: first.applied, remaining: first.remaining, failure: first.failure }, { applied: 8, remaining: 94, failure: null });
    let remaining = first.remaining;
    while (remaining > 0) {
      const step = await applyReadyEurPrices(client, userId, importId);
      assert.equal(step.failure, null);
      assert.ok(step.applied > 0);
      remaining = step.remaining;
    }
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: grouped.id } })).eurSalePrice?.toFixed(2), '200.00');
    assert.equal(await client.productVariant.count({ where: { productId: grouped.id, eurSalePrice: { not: null } } }), 3);
    assert.equal(await client.product.count({ where: { id: { in: productIds }, eurSalePrice: { not: null } } }), 99);
    assert.equal((await client.product.findUniqueOrThrow({ where: { id: grouped.id } })).regularPrice, 5);
  } finally {
    if (importId) await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId: userId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId: userId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.user.deleteMany({ where: { id: userId } });
    await client.$disconnect();
  }
});
