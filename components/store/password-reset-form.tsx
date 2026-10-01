'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { resetPassword } from '@/app/sifre-sifirla/actions';

export default function PasswordResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('token', token);
    startTransition(async () => {
      const result = await resetPassword(form);
      if (result.error) setError(result.error);
      else router.replace('/giris?passwordReset=1');
    });
  }
  return <form className="customer-auth-form" onSubmit={submit}><label>Yeni Şifre<input name="password" type="password" autoComplete="new-password" minLength={10} required /></label><label>Şifre Tekrar<input name="confirmation" type="password" autoComplete="new-password" minLength={10} required /></label>{error && <p className="customer-form-error" role="alert">{error}</p>}<button className="button-gold" type="submit" disabled={pending}>{pending ? 'Kaydediliyor...' : 'Şifreyi Güncelle'}</button></form>;
}
