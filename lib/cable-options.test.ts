import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Prisma } from '@prisma/client';
import CableQuote from '../components/store/cable-quote';
import SiteLocaleProvider from '../components/store/site-locale-provider';
import { cableOptions, cableQuoteSnapshot, formatCableOption, getCableOption, isCableQuoteOnly, validateCableQuoteSelection } from './cable-options';
import { getEurBaseDisplayPrice, getEurSalePrice, hasEurSalePrice } from './sale-currency';
import { getBuiltinTranslations, supportedLocales } from './i18n';

test('provides all NYA and NYM combinations with distinct codes and units', () => {
  assert.equal(cableOptions.length, 395);
  assert.equal(new Set(cableOptions.map((option) => option.code)).size, 395);
  assert.equal(cableOptions.filter((option) => option.code.includes('-NYA-')).length, 320);
  assert.equal(cableOptions.filter((option) => option.code.includes('-NYM-')).length, 75);
  const sample = getCableOption('ID-030-NYA-150-MAVI-100');
  assert.equal(sample?.label, 'NYA (H07V-U / H07V-R) · 1×1,5 mm² · Mavi · 100 metre / top');
  assert.equal(sample?.unit, 'top');
  assert.equal(getCableOption('ID-030-NYM-5X1000-METRE')?.unit, 'metre');
  assert.equal(getCableOption('ID-030-NYM-2X400-50'), undefined);
  assert.equal(getCableOption('ID-030-NYA-150-MAVI-999'), undefined);
  assert.equal(isCableQuoteOnly('İD-030'), true);
  assert.equal(isCableQuoteOnly('İD-020'), false);
});

test('accepts only valid cable options for the cable product', () => {
  const code = 'ID-030-NYA-150-MAVI-100';
  assert.equal(validateCableQuoteSelection('İD-030', code)?.code, code);
  assert.equal(validateCableQuoteSelection('İD-030'), undefined);
  assert.equal(validateCableQuoteSelection('İD-030', 'invalid'), undefined);
  assert.equal(validateCableQuoteSelection('İD-030', code, 'variant'), undefined);
  assert.equal(validateCableQuoteSelection('OTHER', code), undefined);
  assert.equal(validateCableQuoteSelection('OTHER'), null);
});

test('quote snapshot records the selected dimensions, code and order unit', () => {
  const option = validateCableQuoteSelection('İD-030', 'ID-030-NYA-150-MAVI-100');
  assert.ok(option);
  assert.deepEqual(cableQuoteSnapshot(option), [
    'SKU: ID-030-NYA-150-MAVI-100',
    'Seçilen varyant: NYA (H07V-U / H07V-R) · 1×1,5 mm² · Mavi · 100 metre / top',
    'Talep miktarı birimi: top',
  ]);
});

test('menu labels omit technical codes while translating the remaining option parts', () => {
  const translate = (part: string) => ({ Mavi: 'Blue', '100 metre / top': '100 metres / roll' }[part] ?? part);
  const single = getCableOption('ID-030-NYA-150-MAVI-100');
  const multi = getCableOption('ID-030-NYM-5X1000-METRE');
  assert.ok(single);
  assert.ok(multi);
  assert.equal(formatCableOption(single, translate), '1×1,5 mm² · Blue · 100 metres / roll');
  assert.equal(formatCableOption(multi, translate), '5×10 mm² · Metre bazında');
  for (const option of cableOptions) assert.doesNotMatch(formatCableOption(option, (part) => part), /NYA|NYM|H07|NVV|ID-030/i);
});

test('cable quote starts with a single collapsed selector and no selected quote', () => {
  const props: ComponentProps<typeof SiteLocaleProvider> = {
    initialLocale: 'tr',
    initialTranslations: {},
    activeLocales: ['tr'],
    children: createElement(CableQuote, { productId: 'p', productName: 'Kablo', basePrice: 1900 }),
  };
  const html = renderToStaticMarkup(createElement(SiteLocaleProvider, props));
  assert.match(html, /Ana ürün fiyatı/);
  assert.match(html, /1\.900/);
  assert.doesNotMatch(html, /Fiyat sorunuz/);
  assert.match(html, /Stok teyit bekliyor/);
  assert.match(html, /class="cable-choice-trigger"/);
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /role="listbox"|role="option"|NYA|NYM/);
  assert.doesNotMatch(html, /Sepete Ekle|name="cableOptionCode"/);
});

test('cable product has no effective sale price, even when a price is stored', () => {
  const product = { sku: 'İD-030', pricingMode: 'FIXED', currencyCode: 'EUR', regularPrice: 1, eurSalePrice: new Prisma.Decimal(1900) };
  assert.equal(getEurBaseDisplayPrice(product)?.toFixed(2), '1900.00');
  assert.equal(getEurBaseDisplayPrice({ ...product, pricingMode: 'QUOTE_ONLY' }), null);
  assert.equal(getEurBaseDisplayPrice({ ...product, eurSalePrice: null, regularPrice: 0 }), null);
  assert.equal(getEurSalePrice(product), null);
  assert.equal(getEurSalePrice(product, { price: 20 }), null);
  assert.equal(hasEurSalePrice(product), false);
  assert.equal(getEurSalePrice({ ...product, sku: 'İD-020' })?.toNumber(), 1900);
});

test('cable selector labels have translations for each supported locale', () => {
  const labels = ['Ana ürün fiyatı', 'Seçenek fiyatı', 'Fiyat sorunuz', 'Stok teyit bekliyor', 'Kablo seçeneği', 'İletken: Bakır (doğrulanmalı)',
    'Siyah', 'Kahverengi', 'Mavi', 'Gri', 'Kırmızı', 'Sarı', 'Yeşil', 'Sarı-yeşil (topraklama)',
    'Metre bazında', '50 metre / top', '100 metre / top', '200 metre / top', '500 metre / top'];
  for (const { code } of supportedLocales) {
    if (code === 'tr') continue;
    const translations = getBuiltinTranslations(code);
    for (const label of labels) assert.ok(translations[label]?.trim(), `${code}: ${label}`);
  }
});
