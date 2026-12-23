import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import { checkout } from './checkout';

const product = { id: 'p', name: 'Profil', sku: 'P1', unit: 'm', stockUnit: 'm', vatRate: 20, isActive: true,
  stockQuantity: 10, pricingMode: 'FIXED', currencyCode: 'EUR', regularPrice: 9, _count: { variants: 1 } };
const variant = { id: 'v', productId: 'p', sku: 'V1', name: '20 mm', isActive: true, stock: 5, eurSalePrice: new Prisma.Decimal('1.53') };
const line = { id: 'l', product, variant, quantity: 3, variantId: 'v', unitSnapshot: 'm' };
const cart = { id: 'c', items: [line] };

test('checkout captures the selected SKU and recalculates EUR prices', () => {
  const result = checkout(cart);
  assert.equal(result?.total, 4.59);
  assert.equal(result?.items[0].sku, 'V1');
  assert.equal(result?.items[0].unitSnapshot, 'm');
  assert.equal(result?.items[0].variantSnapshot, '20 mm');
  assert.notEqual(result?.digest, checkout({ ...cart, items: [{ ...line, variant: { ...variant, eurSalePrice: new Prisma.Decimal(2) } }] })?.digest);
});

test('rejects stale or unavailable items and aggregates repeated lines', () => {
  assert.equal(checkout(null), null);
  assert.equal(checkout({ ...cart, items: [line, { ...line, id: 'other' }] }), null);
  for (const invalid of [
    { quantity: 0 }, { quantity: 6 }, { unitSnapshot: 'kg' }, { variantId: null, variant: null },
    { variant: { ...variant, productId: 'other' } }, { variant: { ...variant, isActive: false } },
    { product: { ...product, pricingMode: 'QUOTE' } }, { product: { ...product, isActive: false } },
  ]) assert.equal(checkout({ ...cart, items: [{ ...line, ...invalid }] }), null);
});

test('rejects old cart entries for the quote-only cable product', () => {
  assert.equal(checkout({ ...cart, items: [{ ...line, product: { ...product, sku: 'İD-030' } }] }), null);
});
