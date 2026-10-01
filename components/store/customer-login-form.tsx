'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { mergeGuestFavorites } from '@/app/hesabim/actions';

const guestFavoritesKey = 'demiray-guest-favorites-v1';

export default function CustomerLoginForm({ callbackUrl, initialError }: { callbackUrl: string; initialError?: string }) {
  const router = useRouter();
  const [error, setError] = useState(initialError ?? '');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const data = new FormData(event.currentTarget);
    const result = await signIn('credentials', {
      username: String(data.get('email') ?? '').trim().toLowerCase(),
      password: data.get('password'),
      redirect: false,
      callbackUrl,
    });
    setPending(false);
    if (result?.ok) {
      try {
        const favorites: unknown = JSON.parse(window.localStorage.getItem(guestFavoritesKey) ?? '[]');
        if (Array.isArray(favorites) && favorites.length) {
          const merged = await mergeGuestFavorites(favorites);
          if (merged.success) window.localStorage.removeItem(guestFavoritesKey);
        }
      } catch {}
      router.replace(callbackUrl);
      router.refresh();
    } else {
      setError('E-posta veya şifre hatalı.');
    }
  }

  return (
    <form className="customer-auth-form" onSubmit={submit}>
      <label htmlFor="customer-email">E-posta</label>
      <input autoComplete="email" id="customer-email" name="email" type="email" required />
      <label htmlFor="customer-password">Şifre</label>
      <input autoComplete="current-password" id="customer-password" name="password" type="password" required />
      {error && <p className="customer-form-error" role="alert">{error}</p>}
      <button className="button-gold" type="submit" disabled={pending}>{pending ? 'Kontrol ediliyor...' : 'Giriş Yap'} <ArrowRight size={14} /></button>
      <Link href="/sifremi-unuttum">Şifremi Unuttum</Link>
    </form>
  );
}
