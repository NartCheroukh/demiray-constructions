import { prisma } from '@/lib/prisma';
import { hashTranslationSource } from '@/lib/deepl';
import type { Locale, TranslationMap } from '@/lib/i18n';

export async function getStoredTranslations(locale: Locale): Promise<TranslationMap> {
  if (locale === 'tr') return {};

  const entries = await prisma.siteTranslation.findMany({
    where: { locale },
    select: { source: true, value: true, sourceHash: true },
  });

  return Object.fromEntries(
    entries
      .filter(({ source, value, sourceHash }) => value.trim() && sourceHash === hashTranslationSource(source))
      .map(({ source, value }) => [source, value]),
  );
}
