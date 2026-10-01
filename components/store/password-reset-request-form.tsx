'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { requestPasswordReset } from '@/app/sifremi-unuttum/actions';

export default function PasswordResetRequestForm() {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const result = await requestPasswordReset(new FormData(form));
      setMessage(result.error ?? 'E-posta adresi sistemde kayıtlıysa şifre yenileme talimatı gönderildi.');
    });
  }
  return <form className="customer-auth-form" onSubmit={submit}><label htmlFor="reset-email">E-posta</label><input id="reset-email" name="email" type="email" required />{message && <p className={message.startsWith('E-posta adresi') ? 'customer-form-success' : 'customer-form-error'} role="status">{message}</p>}<button className="button-gold" disabled={pending} type="submit">{pending ? 'İşleniyor...' : 'Şifre Yenileme Bağlantısı İste'}</button></form>;
}
