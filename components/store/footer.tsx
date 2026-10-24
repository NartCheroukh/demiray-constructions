import Link from 'next/link';
import { HardHat, Mail, MapPin, Phone } from 'lucide-react';
import { prisma } from '@/lib/prisma';

export default async function Footer() {
  const [categories, settings] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true, parentId: null, showInNavigation: true }, orderBy: { sortOrder: 'asc' }, take: 5 }),
    prisma.siteSetting.findMany({ where: { key: { in: ['company_name', 'address', 'phone', 'email'] } } }),
  ]);
  const settingValues = new Map(settings.map((setting) => [setting.key, setting.value]));

  return (
    <footer className="site-footer">
      <div className="container-shell">
        <div className="footer-columns">
          <div className="footer-brand-column">
            <Link href="/" className="brand-lockup footer-brand">
              <span className="brand-mark"><HardHat size={18} strokeWidth={1.5} /></span>
              <span><span className="brand-name block">DEMİRAY</span><span className="brand-subtitle block">TEDARİK.COM</span></span>
            </Link>
            <p>İnşaat malzemeleri, hırdavat ve çelik profiller için premium tedarik noktanız.</p>
          </div>

          <div className="footer-column">
            <h2>Kategoriler</h2>
            <ul>{categories.map((category) => <li key={category.id}><Link href={`/urunler?kategori=${encodeURIComponent(category.slug)}`}>{category.name}</Link></li>)}</ul>
          </div>

          <div className="footer-column">
            <h2>Hesabım</h2>
            <ul>
              <li><Link href="/giris">Giriş Yap</Link></li>
              <li><Link href="/kayit">Kayıt Ol</Link></li>
              <li><Link href="/hesabim/siparisler">Siparişlerim</Link></li>
              <li><Link href="/sepet">Alışveriş Sepeti</Link></li>
            </ul>
          </div>

          <div className="footer-column footer-contact">
            <h2>İletişim</h2>
            <ul>
              <li><MapPin size={13} /><span>{settingValues.get('address') ?? 'İstanbul / Türkiye'}</span></li>
              <li><Phone size={13} /><a href={`tel:${settingValues.get('phone') ?? '+902125551234'}`}>{settingValues.get('phone') ?? '+90 212 555 12 34'}</a></li>
              <li><Mail size={13} /><a href={`mailto:${settingValues.get('email') ?? 'info@demiray.com.tr'}`}>{settingValues.get('email') ?? 'info@demiray.com.tr'}</a></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 {settingValues.get('company_name') ?? 'Demiraytedarik.com'} — Tüm hakları saklıdır.</span>
          <span className="footer-keywords">İnşaat · Çelik · Hırdavat · Dekorasyon</span>
        </div>
      </div>
    </footer>
  );
}
