'use client';

import { useState, type FormEvent } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight, HardHat } from 'lucide-react';

export default function AdminLoginForm({ callbackUrl, initialError }: { callbackUrl: string; initialError?: string }) {
  const router = useRouter();
  const [error, setError] = useState(initialError ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const result = await signIn('credentials', {
      username: formData.get('username'),
      password: formData.get('password'),
      redirect: false,
      callbackUrl,
    });
    setIsSubmitting(false);
    if (result?.ok) {
      router.replace(callbackUrl);
      router.refresh();
    } else {
      setError('Kullanıcı adı veya şifre hatalı.');
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-panel">
        <div className="admin-login-brand">
          <span className="brand-mark"><HardHat size={20} strokeWidth={1.5} /></span>
          <span><strong>DEMİRAY</strong><small>CONSTRUCTION · YÖNETİM</small></span>
        </div>
        <p className="eyebrow"><span />Güvenli Yönetici Girişi</p>
        <h1>Yönetim paneli</h1>
        <form className="admin-login-form" onSubmit={handleSubmit}>
          <label htmlFor="username">Kullanıcı adı</label>
          <input autoComplete="username" id="username" name="username" required />
          <label htmlFor="password">Şifre</label>
          <input autoComplete="current-password" id="password" name="password" type="password" required />
          {error && <p className="admin-login-error" role="alert">{error}</p>}
          <button disabled={isSubmitting} type="submit">{isSubmitting ? 'Kontrol ediliyor...' : 'Giriş Yap'} <ArrowRight size={14} /></button>
        </form>
      </section>
    </main>
  );
}