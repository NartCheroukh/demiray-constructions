import { prisma } from '@/lib/prisma';
import { hashTranslationSource } from '@/lib/deepl';
import type { Locale, TranslationMap } from '@/lib/i18n';

const cache = new Map<Locale, { expiresAt: number; values: TranslationMap }>();
const inflight = new Map<Locale, Promise<TranslationMap>>();
const generations = new Map<Locale, number>();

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
      select: { source: true, value: true, sourceHash: true },
    });

    const values = Object.fromEntries(
      entries
        .filter(({ source, value, sourceHash }) => value.trim() && sourceHash === hashTranslationSource(source))
        .map(({ source, value }) => [source, value]),
    );
    if ((generations.get(locale) ?? 0) === generation) {
      cache.set(locale, { values, expiresAt: Date.now() + 5_000 });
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
