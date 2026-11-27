import assert from 'node:assert/strict';
import test from 'node:test';
import { createIdentityIndex, damerauLevenshtein, findIdentityCandidates, hasApprovedManualPrice, identityWords, type IdentityProduct } from './catalog-identity';

const product = (id: string, name: string, category: string, variants: IdentityProduct['variants'] = []): IdentityProduct => ({
  id, name, sku: `X-${id}`, category: { name: category, parent: null }, variants,
});

test('manual price approval is bound to the exact pending draft and target', () => {
  const row = { id: 'r', sku: 'A', name: 'Ürün', categoryId: null, eurPrice: { toString: () => '12.5' }, status: 'PENDING', matchProductId: 'p', matchVariantId: null, source: [], issues: [] };
  const after = { sku: row.sku, name: row.name, price: '12.5', categoryId: null, status: 'PENDING', productId: 'p', variantId: null };
  const audit = { entityId: 'r', metadata: JSON.stringify({ manualPriceApproved: true, after }) };
  assert.equal(hasApprovedManualPrice(row, audit), true);
  assert.equal(hasApprovedManualPrice({ ...row, eurPrice: { toString: () => '13' } }, audit), false);
  assert.equal(hasApprovedManualPrice({ ...row, matchProductId: 'other' }, audit), false);
  assert.equal(hasApprovedManualPrice({ ...row, status: 'REJECTED' }, audit), false);
  assert.equal(hasApprovedManualPrice(row, { ...audit, metadata: JSON.stringify({ after }) }), false);
});

test('matches Turkish spelling and word order without dropping product words', () => {
  const products = [product('1', 'Akülü Kırıcı Delici', 'Aletler'), product('2', 'Delici', 'Aletler')];
  const result = findIdentityCandidates('KIRICI AKÜLLÜ DELİCİ', '', ['Aletler'], '', products);
  assert.equal(result.candidates[0].productId, '1');
  assert.equal(result.candidates[0].score, 98);
  assert.equal(result.safe, true);
  assert.equal(findIdentityCandidates('KIRICI DELİCİ', '', [], '', [products[1]]).safe, false);
  assert.equal(damerauLevenshtein('ALAETLERI', 'ALETLERI'), 1);
});

test('requires a margin and uses categories to distinguish duplicate names', () => {
  const products = [product('1', 'Membran', 'Çatı'), product('2', 'Membran', 'Zemin')];
  assert.equal(findIdentityCandidates('MEMBRAN', '', [], '', products).safe, false);
  const result = findIdentityCandidates('MEMBRAN', '', ['ÇATI'], '', products);
  assert.equal(result.safe, true);
  assert.equal(result.candidates[0].productId, '1');
});

test('rejects different model, measurements, variants and unverified brands', () => {
  const products = [{ ...product('1', 'Matkap 18V', 'Alet', [{ id: 'v', name: '50 mm', sku: 'V-1' }]), brand: { name: 'Demir' } }];
  assert.equal(findIdentityCandidates('Matkap 20V', '', [], '', products).safe, false);
  assert.equal(findIdentityCandidates('Matkap 18V 25 mm', '', [], '', products).safe, false);
  assert.equal(findIdentityCandidates('Matkap 18V 50 mm', '', [], 'Başka', products).safe, false);
  assert.equal(findIdentityCandidates('Matkap 18V 50 mm', '', [], 'Demir', products).candidates[0].variantId, 'v');
  const noBrand = [product('2', 'Akülü Matkap', 'Alet')];
  assert.equal(findIdentityCandidates('Akülü Matkap', '', [], 'Bilinmeyen', noBrand).safe, false);
  assert.equal(findIdentityCandidates('Aküllü Matkap', 'X-2', [], 'Bilinmeyen', noBrand).safe, true);
  assert.match(findIdentityCandidates('Aküllü Matkap', 'X-2', [], 'Bilinmeyen', noBrand).candidates[0].reason, /marka doğrulanmadı/);
  assert.equal(findIdentityCandidates('Aküllü Matkap', 'X-2', [], 'Bilinmeyen', [...noBrand, { ...product('3', 'Başka ürün', 'Alet'), sku: 'X-2' }]).safe, false);
});

test('does not perform fuzzy distance calculations on unreasonably long words', () => {
  const name = 'A'.repeat(5000);
  assert.equal(findIdentityCandidates(`${name}B`, '', [], '', [product('1', `${name}C`, 'Alet')]).safe, false);
});

test('allows separated minor spelling errors only with enough exact words and a clear margin', () => {
  const target = product('1', 'Drenaj borusu ek parçalar', 'Boru');
  const result = findIdentityCandidates('Drnej borusu ek parçaları', '', [], '', [target]);
  assert.equal(result.safe, true);
  assert.equal(result.candidates[0].score, 94);
  assert.equal(findIdentityCandidates('Drnej borusu ek parçaları', '', [], '', [target, product('2', target.name, 'Boru')]).safe, false);
  assert.equal(findIdentityCandidates('Drnej borusu ek parçaları 30 mm', '', [], '', [product('3', `${target.name} 20 mm`, 'Boru')]).safe, false);
  assert.equal(findIdentityCandidates('Drnej parçaları', '', [], '', [product('4', 'Drenaj parçalar', 'Boru')]).safe, false);
});

test('matches attached measurement units without relaxing model or measurement checks', () => {
  const products = [product('1', 'Çimento', 'Malzeme', [
    { id: 'v25', name: '25 kg', sku: 'C-25' }, { id: 'v50', name: '50 kg', sku: 'C-50' },
  ])];
  const result = findIdentityCandidates('Çimento (50kg)', '', [], '', products);
  assert.equal(result.safe, true);
  assert.equal(result.candidates[0].variantId, 'v50');
  assert.equal(findIdentityCandidates('Çimento (60kg)', '', [], '', products).safe, false);
  assert.deepEqual(identityWords('H20M 50kg'), ['H20M', '50', 'KG']);
});

test('ignores a standalone conjunction but not an extra product component', () => {
  const target = product('1', 'Şantiye WC ve banyo', 'Şantiye');
  assert.equal(findIdentityCandidates('Şantiye WC banyo', '', [], '', [target]).safe, true);
  assert.equal(findIdentityCandidates('Şantiye WC banyo lavabo', '', [], '', [target]).safe, false);
  assert.equal(findIdentityCandidates('Şantiye WC banyo', '', [], '', [target, product('2', 'Şantiye WC banyo', 'Şantiye')]).safe, false);
});

test('indexed matching preserves numeric tokens, variant ownership and ambiguity', () => {
  const products = [
    { ...product('1', 'Boru 20 mm', 'Çatı', [{ id: 'v1', name: '50 kg', sku: 'SHARED' }]), sku: 'ONE' },
    { ...product('2', 'Boru 20 mm', 'Zemin', [{ id: 'v2', name: '50 kg', sku: 'SHARED' }]), sku: 'TWO' },
    product('3', 'Boru 30 mm', 'Çatı'),
  ];
  const index = createIdentityIndex(products);
  const ambiguous = findIdentityCandidates('50 kg Boru 20mm', 'SHARED', [], '', index);
  assert.equal(ambiguous.safe, false);
  assert.deepEqual(ambiguous.candidates.map((candidate) => candidate.variantId), ['v1', 'v2']);
  const selected = findIdentityCandidates('50kg Boru 20mm', '', ['Çatı'], '', index);
  assert.equal(selected.safe, true);
  assert.equal(selected.candidates[0].variantId, 'v1');
  assert.equal(findIdentityCandidates('Boru 25 mm', '', [], '', index).safe, false);
});
