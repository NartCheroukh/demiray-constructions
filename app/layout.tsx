import type { Metadata } from 'next';
import './globals.css';
import './storefront.css';
import Header from '@/components/store/header';
import Footer from '@/components/store/footer';
import PublicGoldDust from '@/components/store/public-gold-dust';
import SiteLocaleProvider from '@/components/store/site-locale-provider';
import SiteShell from '@/components/store/site-shell';
import { getLocaleDirection, isLocale, type Locale, type TranslationMap } from '@/lib/i18n';
import { cookies, headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { getSiteTranslationsWithVersion } from '@/lib/site-translations';
import { getTemporaryDatabaseErrorKind, retryDatabaseRead } from '@/lib/database-connection';

// Katalog verisi admin panelinden değiştiği için hiçbir sayfa build zamanında dondurulmaz.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  metadataBase: new URL('https://demiraytedarik.com'),
  title: { default: 'Demiray Tedarik | Yapı Malzemeleri ve Çelik Ürünleri', template: '%s | Demiray Tedarik' },
  icons: { icon: '/demiray-logo.svg' },
  description: 'Demiray Tedarik, yapı malzemeleri, kontrplak, inşaat malzemeleri ve kurumsal tedarik çözümleri sunar.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const isOfflineProformaDemo = (await headers()).get('x-proforma-demo') === '1';
  const localeCookie = (await cookies()).get('site-locale')?.value;
  let localeState: { activeLocales: Locale[]; locale: Locale; initialTranslations: TranslationMap };
  try {
    localeState = await retryDatabaseRead(async () => {
      const localeSettings = isOfflineProformaDemo ? [] : await prisma.siteLocale.findMany({
        where: { isActive: true },
        select: { code: true },
      });
      const activeLocales = isOfflineProformaDemo
        ? ['tr' as const]
        : localeSettings.map(({ code }) => code).filter(isLocale);
      const locale = isLocale(localeCookie) && activeLocales.includes(localeCookie) ? localeCookie : 'tr';
      const initialTranslations = isOfflineProformaDemo ? {} : (await getSiteTranslationsWithVersion(locale)).values;
      return { activeLocales, locale, initialTranslations };
    });
  } catch (error) {
    const kind = getTemporaryDatabaseErrorKind(error);
    if (!kind) throw error;
    console.error('[root-layout] Database unavailable after locale read retry; showing temporary service notice.', { kind });
    return (
      <html lang="tr" dir="ltr">
        <body>
          <main className="container-shell py-24" role="alert">
            <h1 className="text-2xl font-semibold">Hizmet geçici olarak kullanılamıyor</h1>
            <p className="mt-4">Lütfen kısa bir süre sonra tekrar deneyin.</p>
            <form action="/" method="get" className="mt-6">
              <button className="underline" type="submit">Tekrar dene</button>
            </form>
          </main>
        </body>
      </html>
    );
  }
  const { activeLocales, locale, initialTranslations } = localeState;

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
