'use client';

import { useEffect } from 'react';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import type { TranslationMap } from '@/lib/i18n';

export default function ProductTranslationLoader({ slug }: { slug: string }) {
  const { locale, loadingTranslations, mergeTranslations } = useSiteLocale();

  useEffect(() => {
    if (locale === 'tr' || loadingTranslations) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/translations/product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, locale }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Product translations unavailable (${response.status}).`);
        const result: { translations: TranslationMap; incomplete: boolean } = await response.json();
        if (result.incomplete) console.warn('Some product translations could not be loaded; source text remains visible.');
        if (!controller.signal.aborted) mergeTranslations(locale, result.translations);
      } catch (error) {
        if (!controller.signal.aborted) console.error('Product translations could not be loaded:', error);
      }
    }
    void load();
    return () => controller.abort();
  }, [slug, locale, loadingTranslations, mergeTranslations]);

  return null;
}
