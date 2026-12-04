import assert from 'node:assert/strict';
import test from 'node:test';
import { mapCatalogVersionRows } from './catalog-bulk';

test('maps product and variant versions only for import rows with matched records', () => {
  const versions = mapCatalogVersionRows([
    { rowId: 'row-1', rowVersion: '1', productId: 'product-1', productVersion: '2', variantId: 'variant-1', variantVersion: '3' },
    { rowId: 'row-2', rowVersion: '4', productId: 'product-1', productVersion: '2', variantId: null, variantVersion: null },
    { rowId: 'row-3', rowVersion: '5', productId: null, productVersion: null, variantId: null, variantVersion: null },
  ]);

  assert.deepEqual([...versions.products], [['product-1', '2']]);
  assert.deepEqual([...versions.variants], [['variant-1', '3']]);
  assert.deepEqual([...versions.rows], [['row-1', '1'], ['row-2', '4'], ['row-3', '5']]);
});
