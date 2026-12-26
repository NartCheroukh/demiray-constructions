import type { Locale } from '@/lib/i18n-core';

export type CurrencyCode = 'TRY' | 'EUR' | 'USD' | 'GBP';

const numberLocales: Record<Locale, string> = {
  tr: 'tr-TR',
  en: 'en-US',
  ar: 'ar-SA-u-nu-latn',
  bs: 'bs-BA',
  hr: 'hr-HR',
  sr: 'sr-RS',
  ro: 'ro-RO',
  de: 'de-DE',
  fr: 'fr-FR',
};

export function formatPrice(value: number, currency: CurrencyCode = 'TRY', locale: Locale = 'tr') {
  return new Intl.NumberFormat(numberLocales[locale], {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPriceParts(value: number, currency: CurrencyCode = 'TRY', locale: Locale = 'tr') {
  const formatter = new Intl.NumberFormat(numberLocales[locale], {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const parts = formatter.formatToParts(value);
  const fractionIndex = parts.findIndex((part) => part.type === 'fraction');
  const decimalIndex = parts.findIndex((part) => part.type === 'decimal');

  if (fractionIndex < 0 || decimalIndex < 0) {
    return { before: parts.map((part) => part.value).join(''), separator: '', fraction: '', after: '' };
  }

  return {
    before: parts.slice(0, decimalIndex).map((part) => part.value).join(''),
    separator: parts[decimalIndex].value,
    fraction: parts[fractionIndex].value,
    after: parts.slice(fractionIndex + 1).map((part) => part.value).join(''),
  };
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function cn(...classes: Array<string | false | undefined | null>) {
  return classes.filter(Boolean).join(' ');
}

const productNameAbbreviations = new Set([
  'PVC', 'EPS', 'XPS', 'MDF', 'HDF', 'OSB', 'LED', 'UV', 'HDPE', 'LDPE',
  'PE', 'PP', 'PPR', 'PPRC', 'ABS', 'PET', 'PU', 'PUR', 'PIR', 'CNC',
  'DKP', 'NPI', 'NPU', 'IPE', 'IPN', 'HEA', 'HEB', 'HEM', 'DIN', 'ISO', 'TSE', 'CE',
]);

export function formatProductName(name: string, locale: Locale = 'tr'): string {
  // Correct legacy display names without changing catalog or order identifiers.
  if (locale === 'tr') {
    const key = name.trim().toLocaleLowerCase('tr');
    if (key === 'kaynakci ayakkabısı') return 'Kaynakçı ayakkabısı';
    if (key === 'refrektörlü iş montu') return 'Reflektörlü iş montu';
  }
  // Preserve the catalog's model codes, especially AIR under Turkish casing.
  if (/^(?:MAX FLEX - 05 AIR (?:Mavi|Gri)|BX-0(?:1|2|3|7|8 ARMOR)) (?:Kompozit|Çelik Burun) İş Güvenlik Ayakkabısı$/.test(name)) return name;
  const cased = name.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const abbreviation = word.toLocaleUpperCase('en');
    if (productNameAbbreviations.has(abbreviation)) return abbreviation;
    if (/\p{L}/u.test(word) && /\p{N}/u.test(word)) return word;
    return word.toLocaleLowerCase(locale);
  });
  return cased.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase(locale));
}
