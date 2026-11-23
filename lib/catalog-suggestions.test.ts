import assert from 'node:assert/strict';
import test from 'node:test';
import { ISSUE, normalizeSku } from './catalog-workbook';
import { suggestSkuAssignments, type SuggestionProduct, type SuggestionRow } from './catalog-suggestions';

const category = { name: 'ÇALIŞAN GÜVENLİĞİ', parent: { name: 'İş Güvenliği Ekipmanları' } };
const product = (id: string, name: string, sku: string, variants: SuggestionProduct['variants'] = []): SuggestionProduct => ({ id, name, sku, category, variants });
let counter = 0;
const row = (sku: string, name: string, overrides: Partial<SuggestionRow> = {}): SuggestionRow => ({
  id: `row-${counter += 1}`, importId: 'imp-1', sku, normalizedSku: normalizeSku(sku), name, categoryLabel: 'iş güvenliği ekipmanları', generalName: 'ÇALIŞAN GÜVENLİĞİ',
  status: 'PENDING', matchProductId: null, matchVariantId: null, issues: [], ...overrides,
});

test('suggests unique, category-confirmed, non-competing assignments even for existing coded SKUs', () => {
  const products = [
    product('1', 'Baret', 'Baret'), product('2', 'Eldiven', '123456'), product('3', 'Çift', 'Çift'), product('4', 'Çift', 'Çift 2'),
    product('5', 'Kask', 'KSK-001'), product('6', 'Maske', 'Maske'), product('7', 'Gözlük', 'Gözlük', [{ id: 'v1', sku: 'CG-090' }]),
  ];
  const rows = [
    row('CG-010', 'BARET'), row('CG-020', 'Eldiven'), row('CG-030', 'Çift'), row('CG-040', 'Kask'), row('CG-050', 'Bilinmeyen'),
    row('CG-060', 'Maske', { categoryLabel: 'DEKORASYON', generalName: 'DUVAR' }), row('CG-070', 'Maske'), row('CG-070', 'Maske'),
    row('CG-090', 'Gözlük'), row('CG-100', ''), row('CG-110', 'Baret', { status: 'REJECTED' }),
  ];
  const { safe, held } = suggestSkuAssignments(rows, products);
  assert.deepEqual(safe.map((item) => [item.newSku, item.productId]).sort(), [['CG-010', '1'], ['CG-020', '2'], ['CG-040', '5']]);
  assert.equal(safe.find((item) => item.newSku === 'CG-040')?.oldSku, 'KSK-001');
  const reasons = Object.fromEntries(held.map((item) => [rows.find((candidate) => candidate.id === item.rowId)!.sku + (item.reason === 'not_pending' ? '-r' : ''), item.reason]));
  assert.equal(reasons['CG-030'], 'ambiguous_name');
  assert.equal(reasons['CG-050'], 'no_name_match');
  assert.equal(reasons['CG-060'], 'category_mismatch');
  assert.equal(reasons['CG-070'], 'duplicate_in_file');
  assert.equal(reasons['CG-090'], 'sku_in_use');
  assert.equal(reasons['CG-100'], 'name_missing');
  assert.equal(reasons['CG-110-r'], 'not_pending');
});

test('holds rows that compete for the same product', () => {
  const { safe, held } = suggestSkuAssignments([row('A-1', 'Baret'), row('A-2', 'Baret')], [product('1', 'Baret', 'Baret')]);
  assert.equal(safe.length, 0);
  assert.deepEqual(held.map((item) => item.reason), ['shared_target', 'shared_target']);
});

test('keeps SKU assignments independent from missing or invalid prices', () => {
  const missing = row('CG-200', 'Baret', { issues: [ISSUE.missingPrice] });
  const stale = row('CG-201', 'Eldiven', { issues: [ISSUE.staleTotal] });
  const invalid = row('CG-202', 'Gözlük', { issues: [ISSUE.invalidPrice] });
  const { safe, held } = suggestSkuAssignments(
    [missing, stale, invalid],
    [product('1', 'Baret', 'Baret'), product('2', 'Eldiven', '123456'), product('3', 'Gözlük', 'Gözlük')],
  );
  assert.deepEqual(safe.map((item) => item.newSku).sort(), ['CG-200', 'CG-201', 'CG-202']);
  assert.deepEqual(held.map((item) => item.reason), []);
});
