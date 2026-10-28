'use client';

import { Star } from 'lucide-react';
import { useState, type FormEvent } from 'react';

export default function ProjectReviewForm({ categorySlug, productId }: { categorySlug?: string; productId?: string }) {
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [open, setOpen] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('');
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/project-reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...(categorySlug ? { categorySlug } : { productId }), rating, reviewerName: form.get('reviewerName'), content: form.get('content') }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? 'Yorum gönderilemedi.');
      setSuccess(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Yorum gönderilemedi.');
    } finally {
      setPending(false);
    }
  }

  return <section className="project-review-submit">
    {productId && <button className="button-gold" type="button" onClick={() => setOpen((current) => !current)}>{open ? 'Yorumu Kapat' : 'Yorum Yap'}</button>}
    {(!productId || open) && <h3>Değerlendirmenizi paylaşın</h3>}
    {success ? <p className="customer-form-success" role="status">Yorumunuz alındı ve onaylandıktan sonra yayınlanacak.</p> : (!productId || open) && (
      <form className="project-review-form" onSubmit={submit}>
        <fieldset><legend>Puanınız</legend><div className="project-review-stars" role="radiogroup" aria-label="1 ile 5 arasında puan verin">
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={rating === value} aria-label={`${value} yıldız`} onClick={() => setRating(value)} onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); setRating(Math.min(5, value + 1)); }
            if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); setRating(Math.max(1, value - 1)); }
          }}><Star size={22} fill={value <= rating ? 'currentColor' : 'none'} /></button>)}
        </div></fieldset>
        <label>Adınız (isteğe bağlı)<input name="reviewerName" maxLength={80} /></label>
        <label>Yorumunuz<textarea name="content" required minLength={5} maxLength={3000} rows={4} /></label>
        {message && <p className="customer-form-error" role="alert">{message}</p>}
        <button className="button-gold" type="submit" disabled={pending || !rating}>{pending ? 'Gönderiliyor...' : 'Yorumu Gönder'}</button>
      </form>
    )}
  </section>;
}
