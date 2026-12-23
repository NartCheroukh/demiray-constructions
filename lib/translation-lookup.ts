import type { TranslationMap } from './i18n-core';

// Turkish catalog names can arrive as NFC/NFD, with different capitalization
// or doubled whitespace. Keep exact keys first, then safely match aliases.
export function translationKey(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('tr-TR');
}

export function createTranslationLookup(map: TranslationMap) {
  const normalized = new Map<string, string>();
  for (const [key, value] of Object.entries(map)) {
    if (!value.trim()) continue;
    const canonical = translationKey(key);
    // A translated counterpart is preferable to a copied source.
    const previous = normalized.get(canonical);
    if (!previous || translationKey(previous) === canonical) normalized.set(canonical, value);
  }
  return (source: string) => {
    const exact = Object.hasOwn(map, source) ? map[source] : undefined;
    const trimmed = source.trim();
    const direct = exact ?? (Object.hasOwn(map, trimmed) ? map[trimmed] : undefined);
    const alias = normalized.get(translationKey(source));
    return direct && translationKey(direct) !== translationKey(source) ? direct : alias ?? direct;
  };
}

// A descriptive name may be stored in the SKU field in legacy records.
// Unlike IPE, M12 or ABC-123, it must not be protected as an identifier.
export function isDescriptiveName(value: string) {
  return /\p{L}{2}/u.test(value) && (/\s/u.test(value.trim()) || /[çğıöşüİÇĞÖŞÜ]/u.test(value) || (!/\d/u.test(value) && /\p{Ll}/u.test(value)));
}
