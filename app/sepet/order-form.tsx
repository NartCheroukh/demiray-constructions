'use client';

import type { ContactDefaults } from '@/lib/customer-defaults';
import { useActionState } from 'react';
import { placeOrder } from './order';

export default function OrderForm({ digest, total, contact }: { contact: ContactDefaults & { address?: string }; digest: string; total: string }) {
  const [error, submit, pending] = useActionState(placeOrder, '');
  return <section className="cart-quote-panel" id="siparis">
    <h2>Sipariş ve teslimat bilgileri</h2>
    <form action={submit} className="customer-account-form quote-request-form">
      <input type="hidden" name="digest" value={digest} />
      <label>Ad soyad<input name="name" defaultValue={[contact.firstName, contact.lastName].filter(Boolean).join(' ')} autoComplete="name" required minLength={3} maxLength={160} /></label>
      <label>Telefon<input name="phone" defaultValue={contact.phone} autoComplete="tel" type="tel" required minLength={10} maxLength={24} /></label>
      <label className="account-form-wide">E-posta<input name="email" defaultValue={contact.email} autoComplete="email" type="email" required maxLength={254} /></label>
      <label className="account-form-wide">Teslimat adresi (il ve ilçe dahil)<textarea autoComplete="street-address" name="address" defaultValue={contact.address} rows={3} required minLength={10} maxLength={600} /></label>
      <label className="account-form-wide">Sipariş notu (isteğe bağlı)<textarea name="notes" rows={2} maxLength={500} /></label>
      <p className="account-form-wide">Ürün toplamı <strong data-no-translate>{total}</strong>. Şimdi ödeme alınmaz ve stok ayrılmaz. Ekibimiz stok durumunu, nakliye ücretini ve ödeme koşullarını sizinle teyit edecek.</p>
      {error && <p className="customer-form-error account-form-wide" role="alert">{error}</p>}
      <button className="button-gold account-form-wide" disabled={pending} type="submit">{pending ? 'Gönderiliyor…' : 'Sipariş Talebini Onayla'}</button>
    </form>
  </section>;
}
