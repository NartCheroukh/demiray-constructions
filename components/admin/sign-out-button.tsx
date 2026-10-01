'use client';

import { signOut } from 'next-auth/react';
import { LogOut } from 'lucide-react';

export default function SignOutButton() {
  return (
    <button className="admin-sign-out" type="button" onClick={() => signOut({ callbackUrl: '/admin-login' })}>
      <LogOut size={14} /> Oturumu Kapat
    </button>
  );
}