'use client';

import { useSiteLocale } from '@/components/store/site-locale-provider';
import { formatPriceParts, type CurrencyCode } from '@/lib/utils';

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
  const priceParts = formatPriceParts(value, currency, locale);
  return (
    <span className={`localized-price${className ? ` ${className}` : ''}`} dir="ltr" data-no-translate>
      {priceParts.before}
      {priceParts.fraction && (
        <span className="localized-price-decimal">{priceParts.separator}{priceParts.fraction}</span>
      )}
      {priceParts.after}
    </span>
  );
}
