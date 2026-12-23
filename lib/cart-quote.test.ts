import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartQuote } from './cart-quote';

const product = { id: 'p1', name: 'Kutu profil', sku: 'K01', unit: 'm', stockUnit: 'm', isActive: true };
const line = { id: 'a', product, variantId: 'v', variant: { productId: 'p1', sku: 'K02', name: '20 × 20', isActive: true }, unitSnapshot: 'm', quantity: 3 };
const cart = { id: 'cart', items: [line] };

test('cart quote preserves SKU, variant, unit and quantity and detects stale carts', () => {
  const first = cartQuote(cart);
  assert.deepEqual(first?.lines, ['Kutu profil / 20 × 20 [K02] × 3 m']);
  assert.equal(first?.digest, cartQuote(cart)?.digest);
  assert.notEqual(first?.digest, cartQuote({ ...cart, id: 'different' })?.digest);
  assert.notEqual(first?.digest, cartQuote({ ...cart, items: [{ ...line, quantity: 4 }] })?.digest);
});
test('empty, inactive, demo, changed unit and mismatched variant carts cannot be submitted', () => {
  assert.equal(cartQuote(null), null);
  assert.equal(cartQuote({ id: 'c', items: [] }), null);
  for (const change of [{ quantity: 0 }, { unitSnapshot: 'kg' }, { product: { ...product, sku: 'DEV-1' } },
    { product: { ...product, isActive: false } }, { variant: null }, { variant: { ...line.variant, productId: 'p2' } }]) {
    assert.equal(cartQuote({ ...cart, items: [line, { ...line, ...change }] }), null);
  }
});

test('requires cable options to be requested on the product page, not from stale cart entries', () => {
  assert.equal(cartQuote({ ...cart, items: [{ ...line, product: { ...product, sku: 'İD-030' } }] }), null);
});
