import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { getEurSalePrice, hasEurSalePrice } from './sale-currency';

test('only fixed EUR prices are eligible for storefront sale', () => {
  assert.equal(hasEurSalePrice({ currencyCode: 'TRY', pricingMode: 'FIXED' }), false);
  assert.equal(hasEurSalePrice({ currencyCode: 'EUR', pricingMode: 'QUOTE_ONLY' }), false);
  assert.equal(hasEurSalePrice({ currencyCode: 'EUR', pricingMode: 'FIXED' }), true);
});

test('a variant never inherits its parent EUR price', () => {
  const product = { currencyCode: 'EUR', pricingMode: 'FIXED', regularPrice: 40, eurSalePrice: new Prisma.Decimal(18) };
  assert.equal(getEurSalePrice(product, { price: null, salePrice: null, eurSalePrice: null }), null);
  assert.equal(getEurSalePrice(product, { price: 25 })?.toFixed(2), '25.00');
  assert.equal(getEurSalePrice(product, { eurSalePrice: new Prisma.Decimal(30) })?.toFixed(2), '30.00');
});
