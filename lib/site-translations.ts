import { getCatalogTerminology } from './storefront-catalog-curated';
import { prisma } from '@/lib/prisma';
import { createHash } from 'node:crypto';
import { hashTranslationSource } from '@/lib/deepl';
import { createTranslationLookup, translationKey } from '@/lib/translation-lookup';
import { getBuiltinTranslations, type Locale, type TranslationMap } from '@/lib/i18n';

const cache = new Map<Locale, { expiresAt: number; values: TranslationMap }>();
const inflight = new Map<Locale, Promise<TranslationMap>>();
const generations = new Map<Locale, number>();
const mergedCache = new WeakMap<TranslationMap, { values: TranslationMap; version: string }>();
// Cross-instance staleness bound for published translation edits; same-instance
// writes still invalidate immediately via invalidateStoredTranslations.
const storedTranslationsTtlMs = 30_000;
const emptyTranslations: TranslationMap = {};

export function invalidateStoredTranslations(locale: Locale) {
  cache.delete(locale);
  inflight.delete(locale);
  generations.set(locale, (generations.get(locale) ?? 0) + 1);
}

export async function getStoredTranslations(locale: Locale): Promise<TranslationMap> {
  if (locale === 'tr') return {};
  const cached = cache.get(locale);
  if (cached && cached.expiresAt > Date.now()) return cached.values;
  const existing = inflight.get(locale);
  if (existing) return existing;
  const generation = generations.get(locale) ?? 0;
  const request = (async () => {
    const entries = await prisma.siteTranslation.findMany({
      where: { locale },
      select: { source: true, value: true, sourceHash: true, isManual: true },
    });

    const curated = createTranslationLookup({ ...getBuiltinTranslations(locale), ...getCatalogTerminology(locale) });
    const values = Object.fromEntries(
      entries
        .filter(({ source, value, sourceHash, isManual }) => value.trim() && sourceHash === hashTranslationSource(source) && (isManual || !curated(source) || translationKey(curated(source)!) === translationKey(source)))
        .map(({ source, value }) => [source, value]),
    );
    if ((generations.get(locale) ?? 0) === generation) {
      cache.set(locale, { values, expiresAt: Date.now() + storedTranslationsTtlMs });
    }
    return values;
  })();
  inflight.set(locale, request);
  try {
    const values = await request;
    if ((generations.get(locale) ?? 0) !== generation) return getStoredTranslations(locale);
    return values;
  } finally {
    if (inflight.get(locale) === request) inflight.delete(locale);
  }
}

// Full translation map served to the storefront: builtin dictionary entries
// overridden by stored (admin/DeepL) values. The version string changes whenever
// the stored map is rebuilt with different content, so responses can be ETagged
// without weakening invalidation.
export async function getSiteTranslationsWithVersion(locale: Locale): Promise<{ values: TranslationMap; version: string }> {
  const stored = locale === 'tr' ? emptyTranslations : await getStoredTranslations(locale);
  const cached = mergedCache.get(stored);
  if (cached) return cached;
  const values = { ...getBuiltinTranslations(locale), ...getCatalogTerminology(locale), ...stored };
  const version = createHash('sha1')
    .update(locale)
    .update('\0')
    .update(JSON.stringify(values))
    .digest('base64url');
  const entry = { values, version };
  mergedCache.set(stored, entry);
  return entry;
}
