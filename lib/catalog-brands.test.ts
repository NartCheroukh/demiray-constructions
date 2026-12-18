import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCatalogBrandName, splitCatalogBrandNames } from './catalog-brands';

test('normalizes workbook brand names and splits combined brands', () => {
  assert.equal(normalizeCatalogBrandName('  İZELTAŞ-NİPPY  '), 'İZELTAŞ-NİPPY');
  assert.deepEqual(splitCatalogBrandNames('DEMİRAY+SİEMENS'), ['DEMİRAY', 'SİEMENS']);
  assert.deepEqual(splitCatalogBrandNames('İZELTAŞ-NİPPY'), ['İZELTAŞ', 'NİPPY']);
  assert.deepEqual(splitCatalogBrandNames('ASAŞ+ŞİŞE CAM'), ['ASAŞ', 'ŞİŞE CAM']);
  assert.deepEqual(splitCatalogBrandNames('NUH'), ['NUH']);
});
