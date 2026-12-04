import Link from 'next/link';
import Image from 'next/image';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import { getSiteContactSettings } from '@/lib/site-settings';
import { getPhoneHref, getWhatsAppHref, sortPhoneContactsByRegion } from '@/lib/contact-links';
import LocaleText from '@/components/store/locale-text';

export default async function Footer() {
  const [categoryRecords, settings] = await Promise.all([
    getActiveCategoryRecords(),
    getSiteContactSettings(),
  ]);
  const categories = categoryRecords
    .filter((category) => category.parentId === null && category.showInNavigation)
    .slice(0, 5);

  return (
    <footer className="site-footer">
      <div className="container-shell">
        <div className="footer-columns">
          <div className="footer-brand-column">
            <Link href="/" className="brand-lockup footer-brand">
              <span className="brand-mark brand-mark-header" aria-hidden="true"><Image src="/demiray-logo.svg" width={36} height={36} alt="" /></span>
              <span><span className="brand-name block">{settings.brandName}</span><span className="brand-subtitle block">{settings.brandSubtitle}</span></span>
            </Link>
            <p><LocaleText>İnşaat malzemeleri, hırdavat ve çelik profiller için premium tedarik noktanız.</LocaleText></p>
          </div>

          <div className="footer-column">
            <h2><LocaleText>Kategoriler</LocaleText></h2>
            <ul>{categories.map((category) => <li key={category.id}><Link href={`/urunler?kategori=${encodeURIComponent(category.slug)}`}><LocaleText>{category.name}</LocaleText></Link></li>)}</ul>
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

          <div className="footer-column footer-contact">
            <h2><LocaleText>İletişim</LocaleText></h2>
            <ul>
              {settings.offices.map((office, index) => <li key={`office-${index}`}><MapPin size={13} /><span><LocaleText>{office.name}</LocaleText>: {office.address}</span></li>)}
              {sortPhoneContactsByRegion(settings.phoneContacts).map((contact, index) => {
                if (!contact.phone) return null;
                const whatsappHref = getWhatsAppHref(contact);
                return (
                  <li key={`phone-${index}`}>
                    <Phone size={13} />
                    <span>
                      <LocaleText>{contact.label.trim() || (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`)}</LocaleText>:{' '}
                      <a href={getPhoneHref(contact)}>{contact.phone}</a>
                      {whatsappHref && <>
                        {' · '}
                        <a href={whatsappHref} target="_blank" rel="noopener"><MessageCircle size={12} aria-hidden="true" /> WhatsApp</a>
                      </>}
                    </span>
                  </li>
                );
              })}
              {settings.emails.map((email, index) => email && <li key={`email-${index}`}><Mail size={13} /><a href={`mailto:${email}`}><LocaleText>{settings.emailLabels[index]?.trim() || (index === 0 ? 'E-posta' : `E-posta ${index + 1}`)}</LocaleText>: {email}</a></li>)}
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© 2026 {settings.companyName} — <LocaleText>Tüm hakları saklıdır.</LocaleText></span>
          <span className="footer-keywords"><LocaleText>İnşaat · Çelik · Hırdavat · Dekorasyon</LocaleText></span>
        </div>
      </div>
    </footer>
  );
}
