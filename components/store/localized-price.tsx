'use client';

import { useSiteLocale } from '@/components/store/site-locale-provider';
import { formatPrice, type CurrencyCode } from '@/lib/utils';

export default function LocalizedPrice({
  value,
  currency = 'TRY',
  className,
}: {
  value: number;
  currency?: CurrencyCode;
  className?: string;
}) {
  const { locale } = useSiteLocale();
  return <span className={className} dir="ltr" data-no-translate>{formatPrice(value, currency, locale)}</span>;
}
