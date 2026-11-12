import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSiteContactSettings } from './site-settings.ts';

test('header can omit the default address while retaining saved addresses', () => {
  const rows = [];

  assert.equal(resolveSiteContactSettings(rows).offices[0].address, 'Düzce, Türkiye');
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, '');

  rows.push({ key: 'address', value: 'Kayıtlı adres' });
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, 'Kayıtlı adres');

  rows.push({ key: 'offices', value: JSON.stringify([{ name: 'Ofis', address: 'Ofis adresi', mapUrl: '' }]) });
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, 'Ofis adresi');
});
