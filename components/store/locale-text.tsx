'use client';

import { useSiteLocale } from '@/components/store/site-locale-provider';
import { formatProductName } from '@/lib/utils';

export default function LocaleText({ children, productName = false }: { children: string; productName?: boolean }) {
  const { translate, locale } = useSiteLocale();
  if (productName) return <span className="product-name-text" data-no-translate>{formatProductName(translate(children), locale)}</span>;
  return <>{translate(children)}</>;
}
