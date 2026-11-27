import assert from 'node:assert/strict';
import test from 'node:test';
import { compareSnapshots, parseCsv, toCsv, toSpreadsheetCsv } from './price-snapshot';

test('round-trips CSV values containing quotes, commas and line breaks', () => {
  const columns = ['id', 'name'] as const;
  const rows = [{ id: '1', name: 'Boru "A", 20 mm\nuzun' }, { id: '2', name: 'Düz' }];
  assert.deepEqual(parseCsv(toCsv(rows, columns)), rows);
});

test('neutralizes spreadsheet formulas in downloaded reports without changing raw snapshots', () => {
  const rows = ['=1+1', ' \t@SUM(1)', '+CMD', '-1', '\ttext', 'ordinary'].map((name) => ({ name }));
  assert.deepEqual(parseCsv(toSpreadsheetCsv(rows, ['name'])), rows.map((row, index) => ({ name: index < 5 ? `'${row.name}` : row.name })));
  assert.deepEqual(parseCsv(toCsv(rows, ['name'])), rows);
});

const product = (id: string, over: Record<string, string> = {}) => ({
  type: 'product', id, product_id: id, sku: `SKU-${id}`, name: `Ürün ${id}`, category: 'K', active: 'true', stock: '5', pricing_mode: 'FIXED', currency: 'TRY',
  regular_price: '10', sale_price: '', eur_sale_price: '', variant_price: '', variant_sale_price: '', variant_eur_price: '', image_count: '2', price_history_count: '1',
  storefront_state: 'Teklif (EUR yok)', ...over,
});

test('compares snapshots: EUR additions are allowed, TRY and other field changes are flagged', () => {
  const before = [product('a'), product('b'), product('c'), product('d')];
  const after = [
    product('a', { eur_sale_price: '12.50', price_history_count: '2', storefront_state: 'EUR fiyatı var' }),
    product('b', { sku: 'NEW-B' }),
    product('c', { regular_price: '11' }),
    product('d', { image_count: '1' }),
    product('e'),
  ];
  const { rows, summary } = compareSnapshots(before, after);
  assert.equal(summary.eurAdded, 1);
  assert.equal(summary.skuChanged, 1);
  assert.equal(summary.tryChanged, 1);
  assert.equal(summary.imageCountChanged, 1);
  assert.equal(summary.added, 1);
  assert.equal(summary.priceHistoryDelta, 1);
  assert.equal(summary.productsWithEurAfter, 1);
  assert.equal(summary.activeWithoutEurAfter, 4);
  assert.equal(rows.find((item) => item.id === 'a')!.changes, 'EUR eklendi');
  assert.equal(rows.find((item) => item.id === 'c')!.changes, 'TRY FİYATI DEĞİŞTİ');
});

test('treats numerically equal prices as unchanged and tolerates older snapshot formats', () => {
  const older = { type: 'product', id: 'x', sku: 'S', name: 'N', category: 'K', active: 'true', stock: '1', pricing_mode: 'FIXED', currency: 'TRY', regular_price: '1', sale_price: '', eur_sale_price: '' };
  const newer = product('x', { sku: 'S', name: 'N', category: 'K', stock: '1', regular_price: '1.00' });
  assert.equal(compareSnapshots([older], [newer]).summary.unchanged, 1);
});
