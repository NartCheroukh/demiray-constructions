import { prisma } from '@/lib/prisma';
import { supportedLocales } from '@/lib/i18n';
import TranslationEditor from '@/components/admin/translation-editor';

export default async function TranslationManagementPage() {
  const [translations, locales, errors] = await Promise.all([
    prisma.siteTranslation.findMany({
      where: { locale: { in: supportedLocales.map(({ code }) => code) } },
      orderBy: [{ source: 'asc' }, { locale: 'asc' }],
      select: { source: true, locale: true, value: true, isManual: true },
    }),
    prisma.siteLocale.findMany({ orderBy: { code: 'asc' }, select: { code: true, isActive: true } }),
    prisma.translationError.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, locale: true, message: true, statusCode: true, traceId: true, createdAt: true },
    }),
  ]);

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow"><span />DEMİRAYTEDARİK.COM</p>
          <h1>Dil ve Çeviri Yönetimi</h1>
        </div>
      </header>
      <p className="translation-editor-note">
        Arayüz metinleri yerel çevirilerle çalışır. Görünür menü kategorileri ve açık ürünün metinleri de gerektiğinde DeepL’e gönderilir;
        önbellekteki çeviri tekrar ücretlendirilmez. Desteklenmeyen diller manuel çeviri olarak kullanılabilir.
      </p>
      <TranslationEditor
        initialTranslations={translations}
        initialLocales={locales}
        recentErrors={errors.map((error) => ({ ...error, createdAt: error.createdAt.toISOString() }))}
        deeplConfigured={Boolean(process.env.DEEPL_API_KEY)}
      />
    </div>
  );
}
