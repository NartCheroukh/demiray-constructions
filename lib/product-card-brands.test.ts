import assert from 'node:assert/strict';
import test from 'node:test';
import { getElectricToolCardBrands, getFlooringCardBrands } from './product-card-brands';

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

test('shows ceramic or laminate flooring brands only on matching non-sample products', () => {
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'SER-001' }), ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik']);
  assert.deepEqual(getFlooringCardBrands({ name: 'Laminant Parke', sku: 'PAR-001' }), ['Çamsan Parke', 'Peli Parke']);
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'DEV-SERAMIK' }), []);
  assert.deepEqual(getFlooringCardBrands({ name: 'Boya', sku: 'BOY-001' }), []);
});
