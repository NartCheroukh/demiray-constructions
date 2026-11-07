import type { Metadata } from 'next';
import './globals.css';
import Header from '@/components/store/header';
import Footer from '@/components/store/footer';
import PublicGoldDust from '@/components/store/public-gold-dust';
import SiteLocaleProvider from '@/components/store/site-locale-provider';
import { isLocale } from '@/lib/i18n';
import { cookies } from 'next/headers';

// Katalog verisi admin panelinden değiştiği için hiçbir sayfa build zamanında dondurulmaz.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Demiraytedarik.com | Yapı Malzemeleri ve Profesyonel Çözümler',
  description: 'Demiraytedarik.com, yapı malzemeleri, kontrplak, inşaat malzemeleri ve kurumsal tedarik çözümleri sunar.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const localeCookie = cookies().get('site-locale')?.value;
  const locale = isLocale(localeCookie) ? localeCookie : 'tr';

  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <SiteLocaleProvider initialLocale={locale} initialTranslations={{}}>
          <div className="min-h-screen text-[var(--foreground)]">
            <PublicGoldDust />
            <Header />
            <main>{children}</main>
            <Footer />
          </div>
        </SiteLocaleProvider>
      </body>
    </html>
  );
}
