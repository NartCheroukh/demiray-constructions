import assert from 'node:assert/strict';
import test from 'node:test';
import { getBuiltinTranslations, getLocaleDirection, supportedLocales } from './i18n';
import { formatPrice, formatPriceParts } from './utils';

const catalogCopy = [
  'Alt kategorileri aç veya kapat',
  'Minimum fiyat',
  'Maksimum fiyat',
  'Sıralama',
  'Filtreleri Uygula',
  'Sıfırla',
  'ürün listeleniyor',
  'Sırala',
  'Önerilen',
  'En yeni',
  'İsim A–Z',
  'Arama ve sıralama uygula',
  'Uygula',
  'Filtreler',
  'Filtrelerinize uygun ürün bulunamadı.',
  'Seçenekleri Gör',
  'Ürün sepete eklendi.',
  'Sepete Git',
  'Teklif İste',
];

test('catalog controls have built-in translations for every active storefront locale', () => {
  for (const { code } of supportedLocales) {
    if (code === 'tr') continue;
    const translations = getBuiltinTranslations(code);
    for (const source of catalogCopy) {
      assert.ok(translations[source]?.trim(), `${code} is missing "${source}"`);
    }
  }
});

test('currency formatting follows the active storefront locale without changing values', () => {
  const amount = 1234.56;
  assert.equal(formatPrice(amount, 'TRY'), formatPrice(amount, 'TRY', 'tr'));
  assert.notEqual(formatPrice(amount, 'TRY', 'en'), formatPrice(amount, 'TRY', 'tr'));
  assert.notEqual(formatPrice(amount, 'TRY', 'de'), formatPrice(amount, 'TRY', 'en'));
});

test('price superscript parts split only the decimal fraction', () => {
  const parts = formatPriceParts(9927.27, 'EUR', 'tr');
  assert.equal(parts.before, '€9.927');
  assert.equal(parts.separator, ',');
  assert.equal(parts.fraction, '27');
  assert.equal(parts.after, '');
});

test('Arabic storefront direction remains right-to-left', () => {
  assert.equal(getLocaleDirection('ar'), 'rtl');
  assert.equal(getLocaleDirection('en'), 'ltr');
});
