import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { createCatalogWorkbook } from './catalog-xlsx-export';

test('exports catalog data with the required columns and text-only formula protection', async () => {
  const buffer = await createCatalogWorkbook([{
    productName: '=HYPERLINK("https://example.invalid","x")',
    category: '\t=1+1',
    productSku: '+CMD',
    variantName: '@SUM(A1)',
    variantSku: '000123',
    eurPrice: '12.30',
    active: false,
  }]);
  const workbook = new ExcelJS.Workbook();
  const bytes = Uint8Array.from(buffer);
  await workbook.xlsx.load(bytes.buffer);
  const sheet = workbook.getWorksheet('Katalog');
  assert.ok(sheet);
  const cells = (row: number) => Array.from({ length: 7 }, (_, index) => sheet!.getRow(row).getCell(index + 1).value);
  assert.deepEqual(cells(1), [
    'Ürün adı', 'Kategori', 'Ürün SKU', 'Varyant adı', 'Varyant SKU', 'EUR satış fiyatı', 'Aktiflik durumu',
  ]);
  assert.deepEqual(cells(2), [
    '\'=HYPERLINK("https://example.invalid","x")',
    '\'\t=1+1',
    '\'+CMD',
    '\'@SUM(A1)',
    '000123',
    12.3,
    false,
  ]);
  for (let column = 1; column <= 5; column += 1) {
    assert.equal(sheet!.getRow(2).getCell(column).type, ExcelJS.ValueType.String);
    assert.equal(typeof sheet!.getRow(2).getCell(column).value, 'string');
  }
});
