// Client-safe i18n primitives. Keep this module free of the builtin dictionary
// tables in lib/i18n.ts so storefront client bundles do not ship every locale.
export const supportedLocales = [
  { code: 'tr', name: 'Türkçe' },
  { code: 'en', name: 'English' },
  { code: 'ar', name: 'العربية' },
  { code: 'bs', name: 'Bosanski' },
  { code: 'hr', name: 'Hrvatski' },
  { code: 'sr', name: 'Српски' },
  { code: 'ro', name: 'Română' },
  { code: 'de', name: 'Deutsch' },
  { code: 'fr', name: 'Français' },
] as const;

export type Locale = (typeof supportedLocales)[number]['code'];
export type TranslationMap = Record<string, string>;

export function getLocaleDirection(locale: Locale) {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function isLocale(value: string | null | undefined): value is Locale {
  return supportedLocales.some((locale) => locale.code === value);
}
