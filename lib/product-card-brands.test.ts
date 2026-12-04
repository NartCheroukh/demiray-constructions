import assert from 'node:assert/strict';
import test from 'node:test';
import { getElectricToolCardBrands, getFlooringCardBrands, getProductDisplayBrand, shouldHideProductBrand } from './product-card-brands';

const categories = new Set(['electric-tools', 'electric-tools-child']);

test('shows each electric tool brand in eligible categories', () => {
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools', sku: 'ELAL-040' }, categories), ['Catpower', 'Bosch', 'Osaka']);
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools-child', sku: 'ELAL-050' }, categories), ['Catpower', 'Bosch', 'Osaka']);
});

test('excludes the three specified products and unrelated or sample products', () => {
  for (const sku of ['ELAL-010', 'ELAL-020', 'ELAL-030', 'DEV-001']) {
    assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools', sku }, categories), []);
  }
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'other', sku: 'ELAL-040' }, categories), []);
  assert.deepEqual(getElectricToolCardBrands({ categoryId: null, sku: 'ELAL-040' }, categories), []);
});

test('preserves ceramic labels but never invents laminate or SPC brands', () => {
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'SER-001' }), ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik']);
  for (const name of ['Laminat Parke', 'Laminant Parke', 'SPC Parke']) {
    assert.deepEqual(getFlooringCardBrands({ name, sku: 'PAR-001' }), []);
    assert.equal(getProductDisplayBrand({ name, sku: 'PAR-001', brand: null }), null);
    const brand = { name: 'Doğrulanmış marka', isActive: true, logo: '/verified-logo.svg' };
    assert.equal(getProductDisplayBrand({ name, sku: 'PAR-001', brand }), brand);
  }
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'DEV-SERAMIK' }), []);
  assert.deepEqual(getFlooringCardBrands({ name: 'Boya', sku: 'BOY-001' }), []);
});

test('hides both supplemental labels and assigned brands on excluded products, including catalog spelling variants', () => {
  for (const name of [
    'Seramik Yapıştırıcı',
    'Seramik Yapıştırıcı Tarağı',
    'seramik yapıştırcı tarağı',
    'SERAMIK YAPISTIRICI TARAGI',
    'Seramik Tokmak',
    'Lamine Parke',
    'Şerifoğlu Lamine Parke',
    'Parke Şiltesi',
    'Parke Kesim Hızarı',
  ]) {
    assert.deepEqual(getFlooringCardBrands({ name, sku: 'OTHER-001' }), [], `${name} should not show flooring/ceramic brands`);
    assert.equal(getProductDisplayBrand({ name, sku: 'OTHER-001', brand: { name: 'Kütahya Seramik', isActive: true } }), null);
    assert.equal(shouldHideProductBrand({ name, sku: 'OTHER-001' }), true);
  }
  for (const sku of ['ZK-020', 'ZK-030', 'ZK-040', 'ZK-100', 'ZK-110', 'ZK-120', 'DEV-001']) {
    assert.equal(getProductDisplayBrand({ name: 'Renamed product', sku, brand: { name: 'Other brand', isActive: true } }), null);
  }
});

test('does not confuse Lamine category names with Lamine parke products or show inactive brands', () => {
  const brand = { name: 'Şerifoğlu Parke', isActive: true };
  assert.equal(shouldHideProductBrand({ name: 'Lamine', sku: 'OTHER' }), false);
  assert.equal(getProductDisplayBrand({ name: 'Lamine Parke', sku: 'OTHER', brand }), null);
  assert.equal(getProductDisplayBrand({ name: 'Laminat Tezgâh', sku: 'OTHER', brand }), brand);
  assert.equal(getProductDisplayBrand({ name: 'Laminant Parke', sku: 'OTHER', brand: { ...brand, isActive: false } }), null);
});
