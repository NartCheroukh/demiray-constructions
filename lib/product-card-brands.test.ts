import assert from 'node:assert/strict';
import test from 'node:test';
import { getElectricToolCardBrands } from './product-card-brands';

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
