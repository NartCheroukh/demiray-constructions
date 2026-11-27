import type { Metadata } from 'next';
import './globals.css';
import Header from '@/components/store/header';
import Footer from '@/components/store/footer';
import PublicGoldDust from '@/components/store/public-gold-dust';
import SiteLocaleProvider from '@/components/store/site-locale-provider';
import SiteShell from '@/components/store/site-shell';
import { getLocaleDirection, isLocale } from '@/lib/i18n';
import { cookies, headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { getStoredTranslations } from '@/lib/site-translations';

// Katalog verisi admin panelinden değiştiği için hiçbir sayfa build zamanında dondurulmaz.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Demiraytedarik.com | Yapı Malzemeleri ve Profesyonel Çözümler',
  description: 'Demiraytedarik.com, yapı malzemeleri, kontrplak, inşaat malzemeleri ve kurumsal tedarik çözümleri sunar.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const isOfflineProformaDemo = (await headers()).get('x-proforma-demo') === '1';
  const localeSettings = isOfflineProformaDemo ? [] : await prisma.siteLocale.findMany({
    where: { isActive: true },
    select: { code: true },
  });
  const activeLocales = isOfflineProformaDemo
    ? ['tr' as const]
    : localeSettings.map(({ code }) => code).filter(isLocale);
  const localeCookie = (await cookies()).get('site-locale')?.value;
  const locale = isLocale(localeCookie) && activeLocales.includes(localeCookie) ? localeCookie : 'tr';
  const initialTranslations = isOfflineProformaDemo ? {} : await getStoredTranslations(locale);

  return (
    <html lang={locale} dir={getLocaleDirection(locale)}>
      <body>
        <SiteLocaleProvider initialLocale={locale} initialTranslations={initialTranslations} activeLocales={activeLocales}>
          <SiteShell
            hideChrome={isOfflineProformaDemo}
            header={isOfflineProformaDemo ? null : <Header />}
            footer={isOfflineProformaDemo ? null : <Footer />}
          >
            <PublicGoldDust />
            {children}
          </SiteShell>
        </SiteLocaleProvider>
      </body>
    </html>
  );
}
