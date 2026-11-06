import Link from 'next/link';
import { HardHat, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getSiteContactSettings } from '@/lib/site-settings';

export default async function Footer() {
  const [categories, settings] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true, parentId: null, showInNavigation: true }, orderBy: { sortOrder: 'asc' }, take: 5 }),
    getSiteContactSettings(),
  ]);

  return (
    <footer className="site-footer">
      <div className="container-shell">
        <div className="footer-columns">
          <div className="footer-brand-column">
            <Link href="/" className="brand-lockup footer-brand">
              <span className="brand-mark"><HardHat size={18} strokeWidth={1.5} /></span>
              <span><span className="brand-name block">{settings.brandName}</span><span className="brand-subtitle block">{settings.brandSubtitle}</span></span>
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
              {settings.offices.map((office, index) => <li key={`office-${index}`}><MapPin size={13} /><span>{office.name}: {office.address}</span></li>)}
              {settings.phoneContacts.map((contact, index) => contact.phone && (
                <li key={`phone-${index}`}>
                  <Phone size={13} />
                  <span>
                    {contact.label.trim() || (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`)}:{' '}
                    <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a>
                    {contact.whatsappEnabled && <>
                      {' · '}
                      <a href={`https://wa.me/${contact.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener"><MessageCircle size={12} aria-hidden="true" /> WhatsApp</a>
                    </>}
                  </span>
                </li>
              ))}
              {settings.emails.map((email, index) => email && <li key={`email-${index}`}><Mail size={13} /><a href={`mailto:${email}`}>{settings.emailLabels[index]?.trim() || (index === 0 ? 'E-posta' : `E-posta ${index + 1}`)}: {email}</a></li>)}
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 {settings.companyName} — Tüm hakları saklıdır.</span>
          <span className="footer-keywords">İnşaat · Çelik · Hırdavat · Dekorasyon</span>
        </div>
      </div>
    </footer>
  );
}
