import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getIstanbulOffice, resolveSiteContactSettings } from './site-settings.ts';

test('header can omit the default address while retaining saved addresses', () => {
  const rows = [];

  assert.equal(resolveSiteContactSettings(rows).offices[0].address, 'Düzce, Türkiye');
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, '');

  rows.push({ key: 'address', value: 'Kayıtlı adres' });
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, 'Kayıtlı adres');

  rows.push({ key: 'offices', value: JSON.stringify([{ name: 'Ofis', address: 'Ofis adresi', mapUrl: '' }]) });
  assert.equal(resolveSiteContactSettings(rows, { useDefaultAddress: false }).offices[0].address, 'Ofis adresi');
});

test('only the city-only Istanbul headquarters uses the Ayvansaray pin', () => {
  const office = { name: 'Merkez Ofis', address: 'İstanbul / Türkiye', mapUrl: '' };
  const location = getIstanbulOffice(office);
  assert.equal(location.address, 'Ayvansaray, Sultan Çeşmesi Cd. No:23, 34087 Fatih/İstanbul');
  assert.equal(location.coordinates, '41.0321412,28.9421947');
  assert.ok(location.mapUrl.includes('!3d41.0321412!4d28.9421947'));
  assert.equal(getIstanbulOffice({...office, address: 'Düzce / Türkiye'}), null);
  assert.equal(getIstanbulOffice({...office, name: 'Şube'}), null);
  assert.equal(getIstanbulOffice({...office, address: 'Kadıköy, İstanbul'}), null);
});
