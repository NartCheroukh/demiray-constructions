'use client';

import { signOut } from 'next-auth/react';

export default function CustomerSignOutButton() {
  return <button className="customer-account-link customer-account-logout" type="button" onClick={() => signOut({ redirect: false, callbackUrl: '/' }).then(() => window.location.replace('/'))}>Çıkış Yap</button>;
}
