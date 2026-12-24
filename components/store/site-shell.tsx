'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import { storefrontCopy } from '@/lib/storefront-copy';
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
  const [toast, setToast] = useState<{ text: string; link: string } | null>(null);
  useEffect(() => {
    let timer: number;
    function added(event: Event) {
      setToast((event as CustomEvent).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setToast(null), 4500);
    }
    window.addEventListener('demiray:cart-added', added);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('demiray:cart-added', added);
    };
  }, []);
  const copy = storefrontCopy[useSiteLocale().locale];
  const pathname = usePathname();
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admin-login';

  if (isAdmin) {
    return <div className="min-h-screen" lang="tr" dir="ltr">{children}</div>;
  }

  return (
    <div className="min-h-screen text-[var(--foreground)]">
      {!hideChrome && <a className="store-skip-link" data-no-translate href="#store-main">{copy.skip}</a>}
      {!hideChrome && header}
      <main id="store-main" tabIndex={-1}>{children}</main>
      {!hideChrome && footer}
      {toast && <aside role="status" data-no-translate style={{
        position: 'fixed', zIndex: 9999, bottom: 'calc(18px + env(safe-area-inset-bottom))',
        insetInlineEnd: 16, display: 'flex', alignItems: 'center', gap: 12, maxWidth: 'calc(100vw - 32px)',
        border: '1px solid #b6995f', borderRadius: 12, background: '#191e25', color: 'white',
        padding: '12px 16px', boxShadow: '0 6px 32px #0006', fontSize: 14,
      }}>
        {toast.text}
        <a href="/sepet" style={{color:'#ead7b3', textDecoration:'underline'}}>{toast.link}</a>
        <button type="button" aria-label={copy.close} onClick={() => setToast(null)} style={{padding: 6}}>×</button>
      </aside>}
    </div>
  );
}
