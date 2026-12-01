import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { confirmedRebarPrice, getEurPriceEstimate, getEurSalePrice, hasEurSalePrice } from './sale-currency';
import { cartUnitMatches, isCartUnitSupported, isStockUnitCompatible, saleUnitsMatch } from './sale-unit';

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

test('an estimated EUR price is display-only and never becomes a sale price', () => {
  const product = {
    currencyCode: 'TRY',
    pricingMode: 'QUOTE_ONLY',
    eurSalePrice: null,
    eurPriceEstimate: new Prisma.Decimal('44.93'),
    eurPriceEstimateMetadata: { displayUnit: 'm²', purchaseAllowed: false },
  };
  assert.equal(getEurPriceEstimate(product)?.amount.toFixed(2), '44.93');
  assert.equal(getEurPriceEstimate(product)?.displayUnit, 'm²');
  assert.equal(getEurSalePrice(product), null);
  assert.equal(getEurSalePrice({ ...product, pricingMode: 'FIXED' }), null);
  assert.equal(getEurPriceEstimate({ ...product, eurPriceEstimate: new Prisma.Decimal(0) }), null);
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

test('supported units preserve the distinction between individual and packaged quantities', () => {
  assert.equal(isCartUnitSupported('kg'), true);
  assert.equal(isCartUnitSupported(' KG '), true);
  assert.equal(isCartUnitSupported('adet'), true);
  assert.equal(isCartUnitSupported('metre'), true);
  assert.equal(isCartUnitSupported('m²'), true);
  assert.equal(isCartUnitSupported('paket'), true);
  assert.equal(isCartUnitSupported('100 M2'), true);
  assert.equal(isCartUnitSupported('top'), false);
  assert.equal(isCartUnitSupported(''), false);
  assert.equal(isCartUnitSupported('toString'), false);
  assert.equal(saleUnitsMatch('Kilogram', 'kg'), true);
  assert.equal(saleUnitsMatch('100 M2', 'm²'), false);
  assert.equal(saleUnitsMatch('25 kg', 'kg'), false);
});

test('unverified stock and stale cart units cannot be treated as the current sale unit', () => {
  assert.equal(isStockUnitCompatible('kg', '__unverified__'), false);
  assert.equal(isStockUnitCompatible('kg', 'adet'), false);
  assert.equal(isStockUnitCompatible('kg', null), true);
  assert.equal(cartUnitMatches('kg', null), false);
  assert.equal(cartUnitMatches('adet', null), true);
  assert.equal(cartUnitMatches('KG', 'kilogram'), true);
});
