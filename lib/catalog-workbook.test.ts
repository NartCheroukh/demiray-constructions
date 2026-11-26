import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { categoriesCompatible, importSku, ISSUE, hasBlockingPriceIssue, namesCompatible, readCatalogWorkbook, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { matchCatalogRows } from './catalog-match';
import { excelSourceMatchesPrice } from './eur-pricing';
import { Prisma } from '@prisma/client';

async function workbook(rows: Array<Array<ExcelJS.CellValue>>, withEur = true) {
  const file = new ExcelJS.Workbook();
  const sheet = file.addWorksheet('Fiyat');
  const header = Array<ExcelJS.CellValue>(14).fill(null);
  header[2] = 'ÜRÜN KODU'; header[3] = 'ÜRÜN ADI'; header[5] = withEur ? '€ KUR' : 'TL KUR'; header[13] = withEur ? 'TOPLAM EUR' : 'TOPLAM';
  sheet.addRow(header);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await file.xlsx.writeBuffer());
}

function row(sku: string, name: string | null, price: ExcelJS.CellValue): Array<ExcelJS.CellValue> {
  const values = Array<ExcelJS.CellValue>(14).fill(null);
  values[2] = sku; values[3] = name; values[13] = price;
  return values;
}

test('preserves cached formulas and holds inconsistent results', async () => {
  const data = await workbook([row('CG-060', 'BARET', { formula: '1+1', result: 5.727272727 }), row('X-2', 'Başka', null)]);
  const parsed = await readCatalogWorkbook(data);
  assert.deepEqual(await readCatalogWorkbook(data), parsed);
  const [first, second] = parsed;
  assert.equal(first.price, '5.73');
  assert.equal(first.source[13].formula, '1+1');
  assert.ok(first.issues.includes(ISSUE.unverifiedFormula));
  assert.equal(second.price, null);
  assert.deepEqual(second.issues, [ISSUE.missingPrice]);
  assert.ok(hasBlockingPriceIssue(second.issues));
});

test('validates formula dependencies and rejects stale or unsupported calculations', async () => {
  const file = new ExcelJS.Workbook();
  const sheet = file.addWorksheet('Fiyat');
  sheet.addRow(['', '', 'ÜRÜN KODU', 'ÜRÜN ADI', 'TL FİYAT', '€ KUR', '', '', '', '', '', '', '', 'TOPLAM EUR']);
  sheet.addRow([null, null, null, null, null, 50, 0.2]);
  sheet.addRow([null, null, 'A-1', 'A', 100, { formula: 'E3/F2', result: 2 }, { formula: 'F3*G2', result: 0.4 }, null, null, null, null, null, null, { formula: 'SUM(F3:M3)', result: 2.4 }]);
  sheet.addRow([null, null, 'B-1', 'B', 100, { formula: 'E4/F2', result: 3 }, { formula: 'F4*G2', result: 0.6 }, null, null, null, null, null, null, { formula: 'SUM(F4:M4)', result: 3.6 }]);
  sheet.addRow([null, null, 'C-1', 'C', null, null, null, null, null, null, null, null, null, { formula: 'ROUND(5,0)', result: 5 }]);
  sheet.addRow([null, null, 'D-1', 'D', 100, { formula: 'E6/F2', result: 2 }, null, null, null, null, null, { formula: 'E6*G2', result: 20 }, null, { formula: 'SUM(F6:M6)', result: 22 }]);
  const parsed = await readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer()));
  assert.ok(!parsed[0].issues.includes(ISSUE.unverifiedFormula));
  assert.ok(parsed[1].issues.includes(ISSUE.unverifiedFormula));
  assert.ok(parsed[2].issues.includes(ISSUE.unverifiedFormula));
  assert.ok(parsed[3].issues.includes(ISSUE.unverifiedFormula));
});

test('detects stale cached totals by checking N against its F–M components', async () => {
  const withComponents = (sku: string, components: number[], total: number) => {
    const values = row(sku, 'Ürün', total);
    components.forEach((value, index) => { values[5 + index] = value; });
    return values;
  };
  const result = await readCatalogWorkbook(await workbook([
    withComponents('OK-1', [10, 1, 1, 1, 1, 1, 1], 16),
    withComponents('STALE-1', [10, 1, 1, 1, 1, 1, 1], 14.5),
    row('NO-PARTS', 'Ürün', 7),
  ]));
  assert.deepEqual(result[0].issues, []);
  assert.ok(result[1].issues.includes(ISSUE.staleTotal));
  assert.ok(hasBlockingPriceIssue(result[1].issues));
  assert.deepEqual(result[2].issues, []);
});

test('accepts a SKU match only when the workbook and catalog names refer to the same item', () => {
  assert.ok(namesCompatible('TOPRAK TUĞLA', 'Toprak Tuğla'));
  assert.ok(namesCompatible('ÇİMENTO 50 KG', 'Çimento', '50 kg'));
  assert.ok(namesCompatible('Kalıp kerestesi Kalas', 'Kalıp kerestesi', 'Kalas'));
  assert.ok(!namesCompatible('Kalas', 'Kalıp kerestesi', 'Kalas'));
  assert.ok(!namesCompatible('Çimento', 'Çimento', '50 kg'));
  assert.ok(!namesCompatible('Çimento 25 KG', 'Çimento', '50 kg'));
  assert.ok(!namesCompatible('GAZBETON TUĞLA', 'Trapez Saç', '1 mm'));
  assert.ok(!namesCompatible('PLAYWOOD', 'Kalıp kerestesi', 'Kalas'));
  assert.ok(!namesCompatible('', 'Ürün'));
});

test('reports product rows with missing SKU rather than silently dropping them', async () => {
  const parsed = await readCatalogWorkbook(await workbook([
    row('', 'SKU eksik ürün', 10),
    row('', 'Başka ürün', null),
    row('OK-1', 'Ürün', null),
  ]));
  assert.equal(parsed.length, 3);
  assert.ok(parsed[0].issues.includes(ISSUE.missingSku));
  assert.ok(parsed[1].issues.includes(ISSUE.missingSku));
  assert.ok(!parsed[0].issues.includes(ISSUE.duplicateInFile));
});

test('requires every supplied category label to match the catalog hierarchy', () => {
  const category = { name: 'Alt', parent: { name: 'Ana' } };
  assert.ok(categoriesCompatible(['Ana', 'Alt'], category));
  assert.ok(!categoriesCompatible(['Ana', 'Farklı'], category));
  assert.ok(!categoriesCompatible(['Ana'], null));
});

test('known category spelling errors match only the correct hierarchy', () => {
  assert.ok(categoriesCompatible(['DEKARASYON', 'ZEMİN KAPLAMA'], { name: 'Zemin Kaplama', parent: { name: 'Dekorasyon' } }));
  assert.ok(categoriesCompatible(['ÇELİK ÜRÜNLER VE AKSAMLARI', 'ÇELİK ÜRETİM ALAETLERİ'], { name: 'Çelik üretim aletleri', parent: { name: 'Çelik Ürünler ve Aksamları' } }));
  assert.ok(!categoriesCompatible(['DEKARASYON', 'ZEMİN KAPLAMA'], { name: 'Duvar Kaplama', parent: { name: 'Dekorasyon' } }));
  assert.ok(!categoriesCompatible(['NALBUR HIRDAVAT', 'EL ALETLERİ'], { name: 'El Aletleri', parent: { name: 'Hırdavat-Nalburiye' } }));
});

test('flags duplicate SKUs, missing names, unreadable formulas and invalid prices', async () => {
  const data = await workbook([
    row('İD-100', 'Bir', null), row('İD-100', 'İki', -3),
    row('MD-210', null, { formula: '1+1' }), row('X', 'Ürün', '1,20'),
    row('Y', 'Ürün', { formula: '1/0', result: { error: '#DIV/0!' } }),
  ]);
  const result = await readCatalogWorkbook(data);
  assert.ok(result[0].issues.includes('Dosyada yinelenen SKU'));
  assert.ok(result[1].issues.includes('Dosyada yinelenen SKU'));
  assert.ok(result[1].issues.includes(ISSUE.invalidPrice));
  assert.ok(result[2].issues.includes('Ürün adı eksik'));
  assert.ok(result[2].issues.includes('Formülün hesaplanmış değeri okunamıyor'));
  assert.ok(result[3].issues.includes(ISSUE.invalidPrice));
  assert.ok(result[4].issues.includes(ISSUE.invalidPrice));
});

test('marks numeric and formula SKU cells invalid even if their cached values look usable', async () => {
  const numeric = row('unused', 'Ürün', 5);
  numeric[2] = 123;
  const formula = row('unused', 'Ürün', 5);
  formula[2] = { formula: '"A-1"', result: 'A-1' };
  const result = await readCatalogWorkbook(await workbook([numeric, formula]));
  assert.ok(result[0].issues.includes(ISSUE.invalidSku));
  assert.ok(result[1].issues.includes(ISSUE.invalidSku));
});

test('normalizes simple SKU formatting and checks collisions after normalization', async () => {
  assert.equal(importSku('KM--130'), 'KM-130');
  assert.equal(importSku('KM400'), 'KM-400');
  assert.equal(importSku('ZK 180'), 'ZK-180');
  assert.equal(importSku('ELAL-180,'), 'ELAL-180');
  assert.equal(importSku('İD-100'), 'İD-100');
  assert.equal(importSku('MODEL-X-1'), 'MODEL-X-1');
  const parsed = await readCatalogWorkbook(await workbook([
    row('KM--130', 'Bir', 10), row('KM-130', 'İki', 12),
  ]));
  assert.ok(parsed.every((item) => item.issues.includes(ISSUE.duplicateInFile)));
});

test('rejects invalid archives, incorrect headers and sheets that do not declare EUR', async () => {
  await assert.rejects(readCatalogWorkbook(Buffer.from('not an xlsx')));
  await assert.rejects(readCatalogWorkbook(await workbook([row('A-1', 'Ürün', 5)], false)), /EUR olarak tanımlı değil/);
  const file = new ExcelJS.Workbook();
  file.addWorksheet('Fiyat').addRow(['Yanlış başlık']);
  await assert.rejects(readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer())), /sütunları/);
  const extra = new ExcelJS.Workbook();
  const sheet = extra.addWorksheet('Fiyat');
  sheet.addRow(['', '', 'ÜRÜN KODU', 'ÜRÜN ADI', '', '€ KUR', '', '', '', '', '', '', '', 'TOPLAM EUR', 'AÇIKLAMA']);
  sheet.addRow(row('A-1', 'Ürün', 5));
  assert.ok((await readCatalogWorkbook(Buffer.from(await extra.xlsx.writeBuffer())))[0].issues.includes(ISSUE.extraColumns));
});

test('reads O totals and merged categories without carrying labels beyond the merge', async () => {
  const file = new ExcelJS.Workbook();
  const sheet = file.addWorksheet('Fiyat');
  sheet.addRow(['KATAGORİ', 'GENEL ADI', 'ÜRÜN KODU', 'ÜRÜN ADI', 'MARKA', 'TL FİYAT', '€ KUR', '', '', '', '', '', '', null, 'TOPLAM']);
  sheet.addRow([null, null, null, null, null, null, 50, 0.2]);
  sheet.addRow(['Ana', 'Alt', 'A-1', 'Bir', null, 100, { formula: 'F3/G2', result: 2 }, { formula: 'G3*H2', result: 0.4 }, null, null, null, null, null, null, { formula: 'SUM(G3:N3)', result: 2.4 }]);
  sheet.addRow([null, null, 'A-2', 'İki', null, 100, { formula: 'F4/G2', result: 3 }, { formula: 'G4*H2', result: 0.6 }, null, null, null, null, null, null, { formula: 'SUM(G4:N4)', result: 3.6 }]);
  sheet.addRow([null, null, 'A-3', 'Üç', null, null, null, null, null, null, null, null, null, null, 7]);
  sheet.mergeCells('A3:A4');
  sheet.mergeCells('B3:B4');
  sheet.getCell('N3').numFmt = '#,##0.0';
  const parsed = await readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer()));
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].price, '2.40');
  assert.deepEqual(parsed[0].issues, []);
  assert.ok(parsed[1].issues.includes(ISSUE.unverifiedFormula));
  assert.equal(parsed[1].category, 'Ana');
  assert.equal(parsed[1].generalName, 'Alt');
  assert.equal(parsed[2].category, '');
  assert.equal(parsed[2].generalName, '');
  const source = [...parsed[0].source, { value: WORKBOOK_VALIDATION_VERSION }];
  assert.ok(excelSourceMatchesPrice({ source, eurPrice: new Prisma.Decimal('2.40') }));
  assert.ok(!excelSourceMatchesPrice({ source, eurPrice: new Prisma.Decimal('2.41') }));
});

test('matches unique identities without altering product data and holds conflicting SKU matches', async () => {
  const rows = await readCatalogWorkbook(await workbook([
    row('V-1', 'BARET M', 5), row('NEW-1', 'BARET', 10), row('SAME', 'Bir', null), row('V-1X', 'Tamamen başka', 4),
  ]));
  const products = [
    { id: '1', name: 'BARET', sku: 'P-1', regularPrice: 100, salePrice: null, currencyCode: 'TRY', category: { name: 'Güvenlik', parent: null }, variants: [{ id: 'v1', name: 'M', sku: 'V-1', price: null, salePrice: null }, { id: 'v3', name: 'L', sku: 'V-1X', price: null, salePrice: null }] },
    { id: '2', name: 'Başka', sku: 'SAME', regularPrice: 2, salePrice: null, currencyCode: 'EUR', category: null, variants: [] },
    { id: '3', name: 'Diğer', sku: 'OTHER', regularPrice: 3, salePrice: null, currencyCode: 'EUR', category: null, variants: [{ id: 'v2', name: 'L', sku: 'SAME', price: 4, salePrice: null }] },
  ];
  const before = JSON.stringify(products);
  const result = matchCatalogRows(rows, products);
  assert.equal(result[0].match?.variantName, 'M');
  assert.equal(result[0].match?.currentPrice, null);
  assert.ok(result[0].issues.some((issue) => issue.includes('EUR değil')));
  assert.equal(result[1].match?.productId, '1');
  assert.equal(result[1].identity?.matchType, 'exact');
  assert.equal(result[2].match, null);
  assert.ok(result[2].issues.some((issue) => issue.includes('birden fazla')));
  assert.equal(result[3].match, null);
  assert.deepEqual(result[3].skuConflict, { productName: 'BARET', variantName: 'L' });
  assert.ok(result[3].issues.some((issue) => issue.startsWith(ISSUE.skuUsedByOther)));
  assert.equal(JSON.stringify(products), before);
});
