import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { confirmedRebarPrice, getEurSalePrice, hasEurSalePrice } from './sale-currency';
import { isCartUnitSupported } from './sale-unit';

test('only fixed EUR prices are eligible for storefront sale', () => {
  assert.equal(hasEurSalePrice({ currencyCode: 'TRY', pricingMode: 'FIXED' }), false);
  assert.equal(hasEurSalePrice({ currencyCode: 'EUR', pricingMode: 'QUOTE_ONLY' }), false);
  assert.equal(hasEurSalePrice({ currencyCode: 'EUR', pricingMode: 'FIXED' }), true);
});

test('an unconfirmed variant never inherits its parent EUR price', () => {
  const product = { currencyCode: 'EUR', pricingMode: 'FIXED', regularPrice: 40, eurSalePrice: new Prisma.Decimal(18) };
  assert.equal(getEurSalePrice(product, { price: null, salePrice: null, eurSalePrice: null }), null);
  assert.equal(getEurSalePrice(product, { price: 25 })?.toFixed(2), '25.00');
  assert.equal(getEurSalePrice(product, { eurSalePrice: new Prisma.Decimal(30) })?.toFixed(2), '30.00');
});

test('only the confirmed 8 mm variant inherits the confirmed EUR per kg price', () => {
  const product = { id: confirmedRebarPrice.productId, unit: 'kg', currencyCode: 'TRY', pricingMode: 'FIXED', eurSalePrice: new Prisma.Decimal('1.53') };
  const variant = { id: confirmedRebarPrice.variantId, eurSalePrice: null, price: 42, salePrice: null };
  assert.equal(getEurSalePrice(product, variant)?.toFixed(2), '1.53');
  assert.equal(getEurSalePrice(product, { ...variant, id: 'another-variant' }), null);
  assert.equal(getEurSalePrice({ ...product, id: 'another-product' }, variant), null);
  assert.equal(getEurSalePrice({ ...product, unit: 'adet' }, variant), null);
  assert.equal(getEurSalePrice({ ...product, eurSalePrice: new Prisma.Decimal('1.54') }, variant), null);
  assert.equal(getEurSalePrice({ ...product, eurSalePrice: null }, variant), null);
  assert.equal(getEurSalePrice({ ...product, pricingMode: 'QUOTE_ONLY' }, variant), null);
  assert.equal(getEurSalePrice(product, { ...variant, eurSalePrice: new Prisma.Decimal('2.25') })?.toFixed(2), '2.25');
  assert.equal(getEurSalePrice({ ...product, currencyCode: 'EUR' }, variant)?.toFixed(2), '42.00');
  assert.equal(getEurSalePrice({ ...product, currencyCode: 'EUR' }, { ...variant, price: null })?.toFixed(2), '1.53');
});

test('non-piece units are not orderable until order units are snapshotted', () => {
  assert.equal(isCartUnitSupported('kg'), false);
  assert.equal(isCartUnitSupported(' KG '), false);
  assert.equal(isCartUnitSupported('adet'), true);
  assert.equal(isCartUnitSupported('AD'), true);
  assert.equal(isCartUnitSupported(' ad '), true);
  assert.equal(isCartUnitSupported('metre'), false);
  assert.equal(isCartUnitSupported('m²'), false);
  assert.equal(isCartUnitSupported('paket'), false);
  assert.equal(isCartUnitSupported('top'), false);
  assert.equal(isCartUnitSupported(''), false);
});
