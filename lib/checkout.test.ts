import { cartQuote } from './cart-quote';
import { estimateLineUnit, estimateSnapshot } from './estimate-cart';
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

test('estimated products use the displayed unit and never enter the confirmed order', () => {
  const item = { ...line, variantId: null, variant: null,
    product: { ...product, _count: {variants: 0}, pricingMode: 'QUOTE_ONLY', stockQuantity: 0,
      stockUnit:'__unverified__', eurPriceEstimate: new Prisma.Decimal('12.34'), eurPriceEstimateMetadata: {displayUnit:'m²'} },
    unitSnapshot:estimateSnapshot('m','m²',null) };
  assert.equal(estimateLineUnit(item),'m²');
  assert.deepEqual(cartQuote({...cart,items:[item]})?.lines,['Profil [P1] × 3 m² (fiyat ve stok teyidi)']);
  assert.equal(checkout({...cart,items:[item]}),null);
  assert.equal(checkout({...cart,items:[line,item]}),null);
  assert.equal(cartQuote({...cart,items:[line,item]})?.lines.length,2);
  assert.equal(cartQuote({...cart,items:[{...item,quantity:1001}]}),null);
  assert.equal(estimateLineUnit({...item,unitSnapshot:estimateSnapshot('m','adet',null)}),null);
  assert.equal(estimateLineUnit({...item,product:{...item.product,eurPriceEstimate:null}}),null);
});

test('estimated variant lines preserve the selected SKU and reject stale variants even when a sale price is added', () => {
  const selected = {...variant,eurSalePrice:null,eurPriceEstimate:new Prisma.Decimal('3.25')};
  const item = {...line,variant:selected,unitSnapshot:estimateSnapshot('m',null,'v')};
  assert.deepEqual(cartQuote({...cart,items:[item]})?.lines,['Profil / 20 mm [V1] × 3 m (fiyat ve stok teyidi)']);
  assert.equal(checkout({...cart,items:[{...item,variant}]}),null);
  assert.equal(estimateLineUnit({...item,variantId:'old'}),null);
  assert.equal(estimateLineUnit({...item,variant:{...selected,isActive:false}}),null);
  assert.equal(estimateLineUnit({...item,variant:null,variantId:null}),null);
});
