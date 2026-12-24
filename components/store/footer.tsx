import Link from 'next/link';
import Image from 'next/image';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import { getSiteContactSettings } from '@/lib/site-settings';
import LocaleText from '@/components/store/locale-text';

export default async function Footer() {
  const [categoryRecords, settings] = await Promise.all([
    getActiveCategoryRecords(),
    getSiteContactSettings({ useDefaultAddress: false }),
  ]);
  const categories = categoryRecords
    .filter((category) => category.parentId === null && category.showInNavigation)
    .sort((a,b) => {
      const priority = (slug: string) => slug === 'proje-yonetimi' ? 0 : slug === 'is-guvenligi-ekipmanlari' ? 1 : 2;
      return priority(a.slug) - priority(b.slug);
    });

  return (
    <footer className="site-footer">
      <div className="container-shell">
        <div className="footer-columns">
          <div className="footer-brand-column">
            <Link href="/" className="brand-lockup footer-brand">
              <span className="brand-mark brand-mark-header" aria-hidden="true"><Image src="/demiray-logo.svg" width={36} height={36} alt="" /></span>
              <span><span className="brand-name block">{settings.brandName}</span><span className="brand-subtitle block">{settings.brandSubtitle}</span></span>
            </Link>
            <p><LocaleText>Yapı malzemeleri, çelik ve hırdavat için teklif alın.</LocaleText></p>
            <Link href="/#iletisim" className="footer-contact"><LocaleText>İletişime geçin</LocaleText> →</Link>
          </div>

          <div className="footer-column">
            <h2><LocaleText>Kategoriler</LocaleText></h2>
            <ul>{categories.map((category) => <li key={category.id}><Link href={category.slug === 'proje-yonetimi' ? '/proje-yonetimi' : `/kategori/${encodeURIComponent(category.slug)}`}><LocaleText>{category.name}</LocaleText></Link></li>)}</ul>
          </div>

          <div className="footer-column">
            <h2><LocaleText>Hesabım</LocaleText></h2>
            <ul>
              <li><Link href="/giris"><LocaleText>Giriş Yap</LocaleText></Link></li>
              <li><Link href="/kayit"><LocaleText>Kayıt Ol</LocaleText></Link></li>
              <li><Link href="/hesabim/siparisler"><LocaleText>Siparişlerim</LocaleText></Link></li>
              <li><Link href="/sepet"><LocaleText>Alışveriş Sepeti</LocaleText></Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {settings.companyName} — <LocaleText>Tüm hakları saklıdır.</LocaleText></span>
          <span className="footer-keywords"><LocaleText>İnşaat · Çelik · Hırdavat · Dekorasyon</LocaleText></span>
        </div>
      </div>
    </footer>
  );
}
