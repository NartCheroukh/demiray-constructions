import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validPhone, validName, directionsLink } from './store-input';

test('local and international phone formats', () => {
  for (const v of ['0532 123 45 67', '2125551234', '+90 (532) 123 45 67', '905321234567', '004915112345678', '+963912345678']) assert.ok(validPhone(v), v);
  for (const v of ['053212345678', '123456789012', '+9053212345678', '0000000000', '555abc1234', '++443322113344']) assert.equal(validPhone(v), false, v);
});
test('names in different alphabets', () => {
  for (const v of ['Çağrı', 'نارت', 'Anne-Marie', "O’Neill"]) assert.ok(validName(v));
  for (const v of ['123', '...', '<b>', 'Ali3']) assert.equal(validName(v), false);
});
test('directions use encoded addresses, never executable URLs', () => {
  const destination = 'Çınar & Gül, İstanbul';
  assert.equal(directionsLink(destination, 'javascript:alert(1)'), 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination));
  assert.equal(directionsLink('', 'javascript:alert(1)'), null);
});
