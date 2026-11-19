'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export default function SiteShell({
  children,
  header,
  footer,
  hideChrome,
}: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
  hideChrome: boolean;
}) {
  const pathname = usePathname();
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admin-login';

  if (isAdmin) {
    return <div className="min-h-screen" lang="tr" dir="ltr">{children}</div>;
  }

  return (
    <div className="min-h-screen text-[var(--foreground)]">
      {!hideChrome && header}
      <main>{children}</main>
      {!hideChrome && footer}
    </div>
  );
}
