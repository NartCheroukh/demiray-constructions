'use client';

import Link from 'next/link';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import { storefrontCopy } from '@/lib/storefront-copy';

export default function StoreError({ error, reset }: { error: Error & {digest?: string}; reset: () => void }) {
  const { locale, translate } = useSiteLocale();
  const copy = storefrontCopy[locale];
  return <section role="alert" className="container-shell service-overview" data-no-translate>
    <p className="eyebrow">DEMİRAY TEDARİK</p>
    <h1>{copy.failed}</h1>
    {error.digest && <p dir="ltr">{error.digest}</p>}
    <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
      <button type="button" className="button-gold" onClick={reset}>{copy.retry}</button>
      <Link href="/" className="button-outline">{translate('Anasayfa')}</Link>
    </div>
  </section>;
}
