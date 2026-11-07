import { prisma } from '@/lib/prisma';
import TranslationEditor from '@/components/admin/translation-editor';

export default async function TranslationManagementPage() {
  const translations = await prisma.siteTranslation.findMany({
    orderBy: [{ source: 'asc' }, { locale: 'asc' }],
    select: { source: true, locale: true, value: true },
  });

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow"><span />DEMİRAYTEDARİK.COM</p>
          <h1>Site Çevirileri</h1>
        </div>
      </header>
      <p className="translation-editor-note">
        Arayüzdeki yaygın ifadeleri seçebilir veya ürün, kategori ve diğer içeriklerden bir metni kaynak alanına yapıştırabilirsiniz.
        Eşleşmeler büyük/küçük harfe duyarlıdır; eksik çeviriler Türkçe gösterilir. Harici çeviri servisi kullanılmaz.
      </p>
      <TranslationEditor initialTranslations={translations} />
    </div>
  );
}
