import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { CatalogMappingRequiredError, CatalogWorkbookError, categoriesCompatible, importSku, ISSUE, hasBlockingPriceIssue, namesCompatible, readCatalogWorkbook, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { matchCatalogRows } from './catalog-match';
import { excelSourceMatchesPrice, hasVerifiedWorkbookSource, workbookUnitMatches } from './eur-pricing';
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

test('detects English headers with invisible characters and skips repeated table headers', async () => {
  const file = new ExcelJS.Workbook();
  const sheet = file.addWorksheet('Products');
  sheet.addRow(['Report']);
  sheet.addRow(['PRODUCT\u200b CODE', 'PRODUCT NAME', 'TOTAL EUR']);
  sheet.addRow(['A-1', 'Item', 12.5]);
  sheet.addRow(['PRODUCT CODE', 'PRODUCT NAME', 'TOTAL EUR']);
  sheet.addRow(['B-1', 'Other', 15]);
  const rows = await readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer()));
  assert.deepEqual(rows.map((item) => [item.sku, item.price, item.excelRow]), [['A-1', '12.50', 3], ['B-1', '15.00', 5]]);
});

test('allows an explicitly skipped unrecognized sheet while processing valid sheets', async () => {
  const file = new ExcelJS.Workbook();
  file.addWorksheet('Notlar').addRow(['Açıklamalar']);
  const sheet = file.addWorksheet('Ürünler');
  sheet.addRow(['SKU', 'PRODUCT NAME', 'TOTAL EUR']);
  sheet.addRow(['A-1', 'Item', 12]);
  const buffer = Buffer.from(await file.xlsx.writeBuffer());
  await assert.rejects(readCatalogWorkbook(buffer), CatalogMappingRequiredError);
  const rows = await readCatalogWorkbook(buffer, [
    { sheet: 'Notlar', headerRow: 1, columns: {}, skip: true },
    { sheet: 'Ürünler', headerRow: 1, columns: { sku: 1, name: 2, price: 3 } },
  ]);
  assert.deepEqual(rows.map((item) => [item.sheet, item.sku, item.price]), [['Ürünler', 'A-1', '12.00']]);
});

test('requires sheet selection for multi-sheet workbooks, including recognized sheets', async () => {
  const file = new ExcelJS.Workbook();
  const headings = ['SKU', 'PRODUCT NAME', 'TOTAL EUR'];
  file.addWorksheet('Fiyatlar').addRows([headings, ['A-1', 'Item', 12]]);
  file.addWorksheet('Arsiv').addRows([headings, ['B-1', 'Archived item', 15]]);
  const buffer = Buffer.from(await file.xlsx.writeBuffer());
  const prompt = await readCatalogWorkbook(buffer).catch((error: unknown) => error);
  assert.ok(prompt instanceof CatalogMappingRequiredError);
  assert.deepEqual(prompt.sheets.map((sheet) => sheet.sheet), ['Fiyatlar', 'Arsiv']);
  const rows = await readCatalogWorkbook(buffer, [
    { sheet: 'Fiyatlar', headerRow: 1, columns: { sku: 1, name: 2, price: 3 } },
    { sheet: 'Arsiv', headerRow: 1, columns: {}, skip: true },
  ]);
  assert.deepEqual(rows.map((item) => [item.sheet, item.sku]), [['Fiyatlar', 'A-1']]);
});

test('reads macro-enabled workbook data without executing macros and detects mismatched extensions', async () => {
  const xlsx = await workbook([row('A-1', 'Ürün', 5)]);
  const zip = await JSZip.loadAsync(xlsx);
  const types = await zip.file('[Content_Types].xml')!.async('string');
  zip.file('[Content_Types].xml', types.replace('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'application/vnd.ms-excel.sheet.macroEnabled.main+xml'));
  zip.file('xl/vbaProject.bin', Buffer.from('not executable application data'));
  const xlsm = await zip.generateAsync({ type: 'nodebuffer' });
  assert.equal((await readCatalogWorkbook(xlsm, [], 'xlsm'))[0].price, '5.00');
  await assert.rejects(readCatalogWorkbook(xlsm, [], 'xlsx'), /uzantısı/);
  await assert.rejects(readCatalogWorkbook(xlsx, [], 'xlsm'), /uzantısı/);
});

test('reads legacy XLS worksheets, preserves SKU text, and maps optional variants', async () => {
  const file = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(file, XLSX.utils.aoa_to_sheet([
    ['PRODUCT CODE', 'PRODUCT NAME', 'TOTAL EUR', 'VARIANT NAME'],
    ['00017', 'Kask', 12.5, 'M beden'],
  ]), 'Ürünler');
  XLSX.utils.book_append_sheet(file, XLSX.utils.aoa_to_sheet([
    ['SKU', 'PRODUCT NAME', 'EUR PRICE'],
    ['00018', 'Halat', 20],
  ]), 'İkinci');
  const buffer = Buffer.from(XLSX.write(file, { bookType: 'xls', type: 'buffer' }));
  const prompt = await readCatalogWorkbook(buffer, [], 'xls').catch((error: unknown) => error);
  assert.ok(prompt instanceof CatalogMappingRequiredError);
  const rows = await readCatalogWorkbook(buffer, prompt.sheets.map(({ sheet, headerRow, columns }) => ({ sheet, headerRow, columns })), 'xls');
  assert.deepEqual(rows.map((item) => [item.sheet, item.sku, item.price, item.source[16].value]), [
    ['Ürünler', '00017', '12.50', 'M beden'],
    ['İkinci', '00018', '20.00', null],
  ]);
  const matched = matchCatalogRows(rows.slice(0, 1), [{
    id: 'product', name: 'Kask', sku: 'PRODUCT-1', regularPrice: 1, salePrice: null, currencyCode: 'EUR',
    category: null, variants: [{ id: 'variant', name: 'M beden', sku: 'OTHER-SKU', price: 1, salePrice: null }],
  }]);
  assert.equal(matched[0].match?.variantId, 'variant');
  await assert.rejects(readCatalogWorkbook(buffer, [], 'xlsx'), /uzantısı/);
  await assert.rejects(readCatalogWorkbook(await workbook([row('A', 'Ürün', 1)]), [], 'xls'), /uzantısı/);
});

test('reads CSV without losing leading SKU zeros or interpreting unsafe prices', async () => {
  const csv = [
    'SKU;PRODUCT NAME;TOTAL EUR',
    '00017;"Test; ürün";1.250,50',
    '00018;Dolar;$1250',
    '00019;Belirsiz;1,250',
    '00020;Formül;=1+1',
    '00021;Boş;',
    '00022;Sıfır;0',
    '=1+1;Kod formülü;5',
  ].join('\r\n');
  const rows = await readCatalogWorkbook(Buffer.from(csv), [], 'csv');
  assert.deepEqual(rows.map((item) => item.sku), ['00017', '00018', '00019', '00020', '00021', '00022', '=1+1']);
  assert.equal(rows[0].name, 'Test; ürün');
  assert.equal(rows[0].price, '1250.50');
  assert.ok(rows.slice(1, 6).every((item) => item.price === null && hasBlockingPriceIssue(item.issues)));
  assert.ok(rows[6].issues.includes(ISSUE.invalidSku));
});

test('reads UTF-16 CSV and rejects malformed, binary and oversized CSV content', async () => {
  const content = 'PRODUCT NAME\tSKU\tEUR PRICE\nÜrün\t0001\t12.50';
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(content, 'utf16le')]);
  const rows = await readCatalogWorkbook(utf16, [], 'csv');
  assert.equal(rows[0].sku, '0001');
  assert.equal(rows[0].price, '12.50');
  await assert.rejects(readCatalogWorkbook(Buffer.from('SKU;PRODUCT NAME\nA;"unclosed'), [], 'csv'));
  await assert.rejects(readCatalogWorkbook(await workbook([row('A', 'Ürün', 1)]), [], 'csv'));
  const large = Buffer.from(`SKU;PRODUCT NAME\n${Array(10000).fill('A;Ürün').join('\n')}`);
  await assert.rejects(readCatalogWorkbook(large, [], 'csv'), /10.000 satır/);
});

test('CSV comma-delimited values and manual mapping retain conservative price checks', async () => {
  const csv = Buffer.from('code,description,amount\n0007,"Item, large","€1,250.50"\n0008,Item,12.500');
  await assert.rejects(readCatalogWorkbook(csv, [], 'csv'), CatalogMappingRequiredError);
  const rows = await readCatalogWorkbook(csv, [{ sheet: 'CSV', headerRow: 1, columns: { sku: 1, name: 2, price: 3 } }], 'csv');
  assert.equal(rows[0].sku, '0007');
  assert.equal(rows[0].price, '1250.50');
  assert.ok(rows[0].issues.includes(ISSUE.unverifiedCurrency));
  assert.equal(rows[1].price, null);
});

test('CSV rows with unquoted separators cannot apply a truncated price or shifted SKU', async () => {
  const csv = Buffer.from('SKU,PRODUCT NAME,EUR PRICE\nA-1,Ürün,1,250.50\nA-2,Diğer,20.00');
  const rows = await readCatalogWorkbook(csv, [], 'csv');
  assert.ok(rows[0].issues.includes(ISSUE.csvStructure));
  assert.ok(rows[0].issues.includes(ISSUE.invalidSku));
  assert.ok(hasBlockingPriceIssue(rows[0].issues));
  assert.equal(rows[0].price, null);
  assert.equal(rows[1].price, '20.00');
  assert.equal(hasBlockingPriceIssue(rows[1].issues), false);
});

test('malformed CSV fuzz inputs produce controlled outcomes', async () => {
  let seed = 1234567;
  const chars = 'AB09;,"\r\n=+@ €';
  for (let sample = 0; sample < 150; sample += 1) {
    let input = 'SKU;PRODUCT NAME;EUR PRICE\n';
    for (let i = 0; i < 80; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      input += chars[seed % chars.length];
    }
    try {
      const rows = await readCatalogWorkbook(Buffer.from(input), [], 'csv');
      assert.ok(rows.every((item) => item.price === null || Number.isFinite(Number(item.price))));
    } catch (error) {
      assert.ok(error instanceof CatalogWorkbookError, `Unexpected error: ${String(error)}`);
    }
  }
});

test('enforces the workbook row limit on generated files', { skip: process.env.CATALOG_STRESS_READER !== '1' }, async () => {
  for (const size of [100, 500, 1000, 2000, 5000, 9999, 10000]) {
    const file = new ExcelJS.Workbook();
    const sheet = file.addWorksheet('Fiyat');
    sheet.addRow(['ÜRÜN KODU', 'ÜRÜN ADI', 'TOPLAM EUR']);
    for (let index = 0; index < size; index += 1) sheet.addRow([`TEST-${index}`, `ÜRÜN ${index}`, 10 + index]);
    const buffer = Buffer.from(await file.xlsx.writeBuffer());
    const start = performance.now();
    if (size === 10000) {
      await assert.rejects(readCatalogWorkbook(buffer), /10.000 satır/);
    } else {
      const result = await readCatalogWorkbook(buffer);
      assert.equal(result.length, size);
      assert.ok(result.every((item) => item.price !== null));
    }
    console.log(JSON.stringify({ reader_products: size, bytes: buffer.length, read_ms: Math.round(performance.now() - start), rejected: size === 10000 }));
  }
});

test('preserves cached formulas and holds inconsistent results', async () => {
  const data = await workbook([row('CG-060', 'BARET', { formula: '1+1', result: 5.727272727 }), row('X-2', 'Başka', null)]);
  const parsed = await readCatalogWorkbook(data);
  assert.deepEqual(await readCatalogWorkbook(data), parsed);
  const [first, second] = parsed;
  assert.equal(first.price, '5.73');
  assert.equal(first.source[15].formula, '1+1');
  assert.ok(first.issues.includes(ISSUE.unverifiedFormula));
  assert.equal(second.price, null);
  assert.deepEqual(second.issues, [ISSUE.missingPrice]);
  assert.ok(hasBlockingPriceIssue(second.issues));
});

test('isolates Excel errors and unsupported cross-sheet formulas from safe rows', async () => {
  const errors = ['#REF!', '#VALUE!', '#DIV/0!', '#N/A', '#NAME?', '#NUM!', '#NULL!'] as const;
  const rows = errors.map((error, index) => row(`ERR-${index}`, `Hata ${index}`, { formula: '1/0', result: { error } }));
  rows.push(row('LINK-1', 'Diğer sayfa', { formula: "'Other'!A1", result: 12 }));
  rows.push(row('SAFE-1', 'Güvenli', 18));
  const parsed = await readCatalogWorkbook(await workbook(rows));
  assert.equal(parsed.length, errors.length + 2);
  assert.ok(parsed.slice(0, errors.length).every((item) => item.price === null && hasBlockingPriceIssue(item.issues)));
  assert.ok(parsed[errors.length].issues.includes(ISSUE.unverifiedFormula));
  assert.equal(parsed[errors.length + 1].price, '18.00');
  assert.equal(hasBlockingPriceIssue(parsed[errors.length + 1].issues), false);
});

test('reads cached shared-formula results without using formula text as a price', async () => {
  const sharedMaster = { formula: '1+1', result: 2, shareType: 'shared', ref: 'N2:N3' };
  const first = row('A-1', 'Bir', sharedMaster);
  const second = row('A-2', 'İki', { sharedFormula: 'N2', result: 2 });
  const result = await readCatalogWorkbook(await workbook([first, second]));
  assert.deepEqual(result.map((item) => item.price), ['2.00', '2.00']);
  assert.ok(result.every((item) => item.source[15].formula && item.issues.includes(ISSUE.cachedFormula)));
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

test('rejects invalid archives, requests mapping for unknown headers and holds unverified currency', async () => {
  await assert.rejects(readCatalogWorkbook(Buffer.from('not an xlsx')));
  assert.ok((await readCatalogWorkbook(await workbook([row('A-1', 'Ürün', 5)], false)))[0].issues.includes(ISSUE.unverifiedCurrency));
  const file = new ExcelJS.Workbook();
  file.addWorksheet('Fiyat').addRow(['Yanlış başlık']);
  await assert.rejects(readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer())), /eşleştirmesi/);
  const extra = new ExcelJS.Workbook();
  const sheet = extra.addWorksheet('Fiyat');
  sheet.addRow(['', '', 'ÜRÜN KODU', 'ÜRÜN ADI', '', '€ KUR', '', '', '', '', '', '', '', 'TOPLAM EUR', 'AÇIKLAMA']);
  sheet.addRow(row('A-1', 'Ürün', 5));
  assert.equal((await readCatalogWorkbook(Buffer.from(await extra.xlsx.writeBuffer())))[0].price, '5.00');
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
  assert.deepEqual(parsed[0].issues, [ISSUE.cachedFormula]);
  assert.ok(parsed[1].issues.includes(ISSUE.unverifiedFormula));
  assert.equal(parsed[1].category, 'Ana');
  assert.equal(parsed[1].generalName, 'Alt');
  assert.equal(parsed[2].category, '');
  assert.equal(parsed[2].generalName, '');
  const source = [...parsed[0].source, { value: WORKBOOK_VALIDATION_VERSION }];
  assert.ok(excelSourceMatchesPrice({ source, eurPrice: new Prisma.Decimal('2.40') }));
  assert.ok(!excelSourceMatchesPrice({ source, eurPrice: new Prisma.Decimal('2.41') }));
});

test('reads unit-column workbooks and holds inconsistent components and duplicate codes', async () => {
  const file = new ExcelJS.Workbook();
  const sheet = file.addWorksheet('Fiyat');
  sheet.addRow(['KATAGORİ', 'GENEL ADI', 'ÜRÜN KODU', 'ÜRÜN ADI', 'MARKA', 'BR', 'TL FİYAT', '€ KUR', 'KAR MARJI', 'GÜMRÜK', 'NAKLİYE', 'GÜMRÜK 2', 'NAKLİYE 2', 'KAR MARJI 2', null, 'TOPLAM', 'DIŞ FİYAT']);
  sheet.addRow([null, null, null, null, null, null, null, 50, 0.2, 0.1, 0.1, 0.3, 0.1, 0.3]);
  sheet.addRow(['Ana', 'Alt', 'A-1', 'Baret', 'Marka', 'AD', 100, { formula: 'G3/H2', result: 2 }, 0.4, 0.2, 0.2, 0.6, 0.2, 0.6, null, { formula: 'SUM(H3:O3)', result: 4.2 }]);
  sheet.addRow(['Ana', 'Alt', 'B-1', 'Ürün', null, 'AD', 100, 2, 0.4, 0.2, 20, 0.6, 0.2, 0.6, null, 25]);
  sheet.addRow(['Ana', 'Alt', 'C-1', 'Bir', null, 'AD', 100, 2, 0.4, 0.2, 0.2, 0.6, 0.2, 0.6, null, 4.2]);
  sheet.addRow(['Ana', 'Alt', 'C-1', 'İki', null, 'AD', 100, 2, 0.4, 0.2, 0.2, 0.6, 0.2, 0.6, null, 4.2]);
  const parsed = await readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer()));
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].price, '4.20');
  assert.ok(!hasBlockingPriceIssue(parsed[0].issues));
  assert.ok(excelSourceMatchesPrice({ source: [...parsed[0].source, { value: WORKBOOK_VALIDATION_VERSION }], eurPrice: new Prisma.Decimal('4.20') }));
  assert.ok(parsed[1].issues.includes(ISSUE.unusualComponents));
  assert.ok(parsed[1].issues.includes(ISSUE.staleTotalP));
  assert.ok(parsed.slice(2).every((item) => item.issues.includes(ISSUE.manualConflict) && hasBlockingPriceIssue(item.issues)));
  const products = [{ id: '1', name: 'Baret', sku: 'A-1', regularPrice: 10, salePrice: null, currencyCode: 'TRY', category: { name: 'Alt', parent: { name: 'Ana' } }, brand: { name: 'Marka' }, variants: [] }];
  assert.equal(matchCatalogRows(parsed, products)[0].identity?.productId, '1');
  const conflict = matchCatalogRows(parsed, [{ ...products[0], name: 'Farklı ürün' }])[0];
  assert.ok(conflict.issues.includes(ISSUE.manualConflict));
  assert.ok(hasBlockingPriceIssue(conflict.issues));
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

test('detects moved headings, multiple sheets and requires mapping for unknown headings', async () => {
  const file = new ExcelJS.Workbook();
  const first = file.addWorksheet('Fiyatlar');
  first.addRow(['Başlık']);
  first.addRow(['  ürün   adı  ', 'TOPLAM EUR', 'katagori', ' ürün kodu ', 'BR']);
  first.addRow(['Baret', 10, 'Güvenlik', 'A-1', '25 KG']);
  const second = file.addWorksheet('Kodlar');
  second.addRow(['SKU']);
  second.addRow(['B-1']);
  const buffer = Buffer.from(await file.xlsx.writeBuffer());
  const prompt = await readCatalogWorkbook(buffer).catch((error: unknown) => error);
  assert.ok(prompt instanceof CatalogMappingRequiredError);
  const rows = await readCatalogWorkbook(buffer, prompt.sheets.map(({ sheet, headerRow, columns }) => ({ sheet, headerRow, columns })));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((item) => [item.sheet, item.excelRow, item.sku, item.price]), [['Fiyatlar', 3, 'A-1', '10.00'], ['Kodlar', 2, 'B-1', null]]);
  const source = [...rows[0].source, { value: WORKBOOK_VALIDATION_VERSION }];
  assert.equal(workbookUnitMatches(source, 'kg'), false);
  assert.equal(workbookUnitMatches(source, '25 kg'), true);
  const products = [{ id: '1', name: 'Ürün', sku: 'B-1', regularPrice: 1, salePrice: null, currencyCode: 'EUR', category: null, variants: [] }];
  assert.equal(matchCatalogRows([rows[1]], products)[0].identity?.productId, '1');
  const unknown = new ExcelJS.Workbook();
  unknown.addWorksheet('Manuel').addRows([['Kod', 'Fiyat EUR'], ['C-1', 4]]);
  const bytes = Buffer.from(await unknown.xlsx.writeBuffer());
  await assert.rejects(readCatalogWorkbook(bytes), CatalogMappingRequiredError);
  const mapped = await readCatalogWorkbook(bytes, [{ sheet: 'Manuel', headerRow: 1, columns: { sku: 1, price: 2 } }]);
  assert.equal(mapped[0].price, '4.00');
  assert.ok(!mapped[0].issues.includes(ISSUE.unverifiedCurrency));
});

test('preserves verified legacy drafts without accepting a malformed new source', () => {
  const cells = Array.from({ length: 14 }, () => ({ value: null }));
  assert.ok(hasVerifiedWorkbookSource([...cells, { value: 'catalog-eur-validation-v4' }]));
  assert.ok(!hasVerifiedWorkbookSource([...cells, { value: WORKBOOK_VALIDATION_VERSION }]));
});

test('locates the same EUR total in different columns', async () => {
  for (const column of [14, 15, 16, 24]) {
    const file = new ExcelJS.Workbook();
    const sheet = file.addWorksheet('Fiyat');
    sheet.getCell('B3').value = 'ÜRÜN ADI';
    sheet.getCell('F3').value = 'ÜRÜN KODU';
    sheet.getRow(3).getCell(column).value = 'TOPLAM EUR';
    sheet.getCell('B4').value = 'Baret';
    sheet.getCell('F4').value = 'A-1';
    sheet.getRow(4).getCell(column).value = { formula: '5+5', result: 10 };
    const [row] = await readCatalogWorkbook(Buffer.from(await file.xlsx.writeBuffer()));
    assert.equal(row.price, '10.00');
    assert.ok(!hasBlockingPriceIssue(row.issues));
  }
});

test('checks the supplied real workbook and a reordered copy', { skip: !process.env.CATALOG_WORKBOOK_FIXTURE }, async () => {
  const bytes = await readFile(process.env.CATALOG_WORKBOOK_FIXTURE!);
  const rows = await readCatalogWorkbook(bytes);
  const named = rows.filter((item) => item.sku && item.name);
  assert.equal(rows.length, 468);
  assert.equal(named.length, 467);
  assert.equal(named.filter((item) => item.price).length, 135);
  assert.equal(named.filter((item) => item.issues.includes(ISSUE.missingPrice)).length, 331);
  assert.equal(named.filter((item) => item.issues.includes(ISSUE.zeroPrice)).length, 1);
  assert.equal(named.filter((item) => item.source[15].formula && item.source[15].value !== null).length, 136);
  assert.equal(named.filter((item) => item.source[5].value === null).length, 378);
  assert.equal(named.filter((item) => item.issues.includes(ISSUE.missingPrice) && typeof item.source[6].value === 'number').length, 62);
  assert.equal(new Set(named.map((item) => item.category).filter(Boolean)).size, 6);
  assert.equal(rows.filter((item) => item.sku === 'İD-100' && item.issues.includes(ISSUE.duplicateInFile)).length, 2);
  assert.ok(rows.some((item) => item.sku === 'MD-210' && item.issues.includes(ISSUE.missingName)));
  assert.ok(rows.some((item) => item.sku === 'ELAL-180,' && importSku(item.sku) === 'ELAL-180'));
  const original = new ExcelJS.Workbook();
  await original.xlsx.load(Uint8Array.from(bytes).buffer);
  assert.equal(original.worksheets[0].model.merges.length, 32);
  for (const totalColumn of [14, 15, 16, 24]) {
    const copy = new ExcelJS.Workbook();
    const sheet = copy.addWorksheet('Sayfa1');
    const swap = (column: number) => column === 3 ? 4 : column === 4 ? 3 : column === 16 ? totalColumn : column === totalColumn ? 16 : column;
    const letter = (column: number) => column <= 26 ? String.fromCharCode(64 + column) : `A${String.fromCharCode(64 + column - 26)}`;
    const convert = (formula: string) => formula
      .replace(/SUM\(([A-Z])(\d+):([A-Z])\2\)/g, (_, from: string, row: string, to: string) => {
        const cells: string[] = [];
        for (let column = from.charCodeAt(0); column <= to.charCodeAt(0); column += 1) cells.push(`${String.fromCharCode(column)}${row}`);
        return `SUM(${cells.join(',')})`;
      })
      .replace(/(\$?)([A-Z]+)(\$?\d+)/g, (_, absolute: string, col: string, row: string) => {
        const number = [...col].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0);
        return `${absolute}${letter(swap(number))}${row}`;
      });
    original.worksheets[0].eachRow((row, number) => row.eachCell((cell, column) => {
      const target = sheet.getRow(number).getCell(swap(column));
      if (cell.formula) target.value = { formula: convert(cell.formula), result: cell.result };
      else target.value = cell.value;
      target.numFmt = cell.numFmt;
    }));
    for (const merge of original.worksheets[0].model.merges) sheet.mergeCells(merge);
    const reordered = await readCatalogWorkbook(Buffer.from(await copy.xlsx.writeBuffer()));
    assert.deepEqual(reordered.map((item) => [item.sku, item.name, item.price]), rows.map((item) => [item.sku, item.name, item.price]));
    assert.deepEqual(reordered.map((item) => item.issues), rows.map((item) => item.issues));
  }
});
