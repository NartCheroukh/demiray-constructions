'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { validPhone } from '@/lib/store-input';
import { registerCustomer } from '@/app/kayit/actions';

export default function CustomerRegistrationForm() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const data = new FormData(form);
      if (!validPhone(String(data.get('phone') ?? ''))) {
        setError('Türkiye için 05xx xxx xx xx, yurt dışı için + ve ülke kodunu kullanın.');
        return;
      }
      const result = await registerCustomer(data);
      if (result.error) setError(result.error);
      else router.push('/giris?registered=1');
    });
  }

  return (
    <form className="customer-auth-form customer-register-form" onSubmit={submit}>
      <div className="customer-form-grid">
        <label>Ad<input name="firstName" autoComplete="given-name" required minLength={2} maxLength={80} /></label>
        <label>Soyad<input name="lastName" autoComplete="family-name" required minLength={2} maxLength={80} /></label>
        <label className="customer-form-wide">E-posta<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label>Telefon<input name="phone" type="tel" autoComplete="tel" maxLength={24} placeholder="05xx xxx xx xx / +…" required /></label>
        <label>Firma Adı <span>(isteğe bağlı)</span><input name="companyName" autoComplete="organization" maxLength={160} /></label>
        <label>Şifre<input name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} /></label>
        <label>Şifre Tekrar<input name="passwordConfirmation" type="password" autoComplete="new-password" required /></label>
      </div>
      <label className="customer-legal-check"><input type="checkbox" name="acceptedLegal" required /> Gizlilik ve kullanım koşullarını okudum, kabul ediyorum.</label>
      {error && <p className="customer-form-error" role="alert">{error}</p>}
      <button className="button-gold" disabled={pending} type="submit">{pending ? 'Hesap oluşturuluyor...' : 'Hesap Oluştur'}</button>
    </form>
  );
}
