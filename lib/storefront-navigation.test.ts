import test from 'node:test';
import assert from 'node:assert/strict';
import { customerDestination, catalogParams, structuredData } from './storefront-navigation';
import { supportedLocales } from './i18n-core';
import { storefrontCopy } from './storefront-copy';

test('account navigation stays within the storefront and retains a return query', () => {
  for (const value of [null, undefined, [], ['/sepet'], 'https://example.org/', '/admin', '/giris', '/api/auth', '//example.org']) {
    assert.equal(customerDestination(value), '/hesabim');
  }
  for (const path of ['/sepet', '/hesabim/favoriler', '/urunler?q=vida&sayfa=2', '/urun/cimento#teklif-iste']) {
    assert.equal(customerDestination(path), path);
  }
});

test('catalog parameters accept repeated values without breaking the results page', () => {
  assert.deepEqual(catalogParams({q:[' vida ', ''], marka:['abc'], sayfa:'2', siralama:'isim', min:'5.25', extra:'no'}), {
    q:'vida', marka:'abc', sayfa:'2', siralama:'isim', min:'5.25',
  });
  assert.deepEqual(catalogParams({q:[], min:'-2', max:'n/a', sayfa:'1.5', stok:'0', siralama:'?'}), {});
  assert.equal(catalogParams({q:'v'.repeat(150)}).q?.length,120);
});

test('product structured data preserves literal special characters safely', () => {
  const product = {name:'Çelik < 6 mm & 8 mm'};
  const json = structuredData(product);
  assert.equal(json.includes('<'),false);
  assert.deepEqual(JSON.parse(json),product);
});

test('every enabled language has navigation, search and error feedback', () => {
  for (const {code} of supportedLocales) {
    const copy = storefrontCopy[code];
    assert.deepEqual(Object.keys(copy).sort(),Object.keys(storefrontCopy.tr).sort());
    for (const message of Object.values(copy)) assert.ok(message.trim().length);
  }
});
