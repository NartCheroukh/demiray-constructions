'use client';

import { useSiteLocale } from '@/components/store/site-locale-provider';

export default function LocaleText({ children }: { children: string }) {
  const { translate } = useSiteLocale();
  return <>{translate(children)}</>;
}
