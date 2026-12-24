'use client';

import { useState, useTransition, type ReactNode } from 'react';

export default function AccountEditor({ action, children, className }: {
  action: (data: FormData) => Promise<string | undefined>;
  children: ReactNode;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  return <form className={className} aria-busy={pending} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback(null);
    start(async () => {
      try {
        const error = await action(data);
        if (!error && form.querySelector('input[type="password"]')) form.reset();
        setFeedback(error ?? '');
      } catch {
        setFeedback('İşlem doğrulanamadı. Sayfayı yenileyip bilgilerinizi kontrol edin.');
      }
    });
  }}>
    {children}
    {pending && <p className="account-form-wide" role="status">Kaydediliyor…</p>}
    {feedback !== null && (feedback
      ? <p className="customer-form-error account-form-wide" role="alert">{feedback}</p>
      : <p className="customer-form-success account-form-wide" role="status">Değişiklikler kaydedildi.</p>)}
  </form>;
}
