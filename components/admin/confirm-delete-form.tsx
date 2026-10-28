'use client';

import type { FormEvent } from 'react';

export default function ConfirmDeleteForm({
  action,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  children: React.ReactNode;
}) {
  function confirm(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm('Bu kayıt ve ilişkili bilgiler kalıcı olarak silinsin mi?')) event.preventDefault();
  }
  return <form action={action} onSubmit={confirm}>{children}</form>;
}
