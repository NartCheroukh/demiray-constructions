'use client';

import { useSiteLocale } from '@/components/store/site-locale-provider';
import { storefrontCopy } from '@/lib/storefront-copy';
import type { ContactDefaults } from '@/lib/customer-defaults';

import { useState, useTransition } from 'react';
import { requestCartQuote, requestProductQuote } from '@/app/urun/actions';

export default function QuoteRequestForm({
  digest,
  productId,
  productName,
  initialName,
  initialEmail, contact,
  variantId,
  cableOptionCode,
  unit = 'adet',
}: {
  digest?: string;
  productId?: string;
  productName: string;
  initialName?: string;
  initialEmail?: string;
  contact?: ContactDefaults;
  variantId?: string;
  cableOptionCode?: string;
  unit?: string;
}) {
  const { translate, locale } = useSiteLocale();
  const copy = storefrontCopy[locale];
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [pending, startTransition] = useTransition();
  const [firstName = '', ...lastName] = (initialName ?? '').split(' ');

  if (success) {
    return <p className="customer-form-success" role="status">Teklif talebiniz alındı. Ekibimiz en kısa sürede sizinle iletişime geçecek.</p>;
  }

  return (
    <form
      id="teklif-iste"
      className="customer-account-form quote-request-form"
      aria-busy={pending}
      onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const formData = new FormData(event.currentTarget);
        setMessage('');
        startTransition(async () => {
          try {
            const result = await (digest ? requestCartQuote(formData) : requestProductQuote(formData));
            if (result.success) setSuccess(true);
            else setMessage(result.error ?? copy.failed);
          } catch { setMessage(copy.failed); }
        });
      }}
    >
      {digest ? <input type="hidden" name="digest" value={digest} /> : <input type="hidden" name="productName" value={productName} />}
      {productId && <input type="hidden" name="productId" value={productId} />}
      {variantId && <input type="hidden" name="variantId" value={variantId} />}
      {cableOptionCode && <input type="hidden" name="cableOptionCode" value={cableOptionCode} />}
      <label>Ad<input name="name" autoComplete="given-name" defaultValue={contact?.firstName ?? firstName} required minLength={2} maxLength={80} /></label>
      <label>Soyad<input name="surname" autoComplete="family-name" defaultValue={contact?.lastName ?? lastName.join(' ')} required minLength={2} maxLength={80} /></label>
      <label>E-posta<input name="email" autoComplete="email" type="email" defaultValue={contact?.email ?? initialEmail} required maxLength={254} /></label>
      <label>Telefon<input name="phone" autoComplete="tel" defaultValue={contact?.phone} type="tel" required minLength={10} maxLength={24} /></label>
      <label>Firma Adı<span>(isteğe bağlı)</span><input name="company" autoComplete="organization" defaultValue={contact?.company} maxLength={160} /></label>
      {!digest && <label><span data-no-translate>{unit === 'adet' ? translate('Adet') : copy.quantity + ' (' + translate(unit) + ')'}</span><input name="requestedQty" type="number" min={1} max={1000000} step={1} defaultValue={1} required /></label>}
      <label className="account-form-wide">Açıklama<span>(isteğe bağlı)</span><textarea name="description" maxLength={1000} rows={3} /></label>
      {message && <p className="customer-form-error" role="alert">{message}</p>}
      <button className="button-gold" type="submit" disabled={pending}>{pending ? 'Gönderiliyor...' : 'Teklif İste'}</button>
    </form>
  );
}
