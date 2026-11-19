import type { Locale } from '@/lib/i18n';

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
