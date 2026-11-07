import Link from 'next/link';
import { ArrowRight, Award, Clock3, Layers3, Mail, MapPin, MessageCircle, PackageCheck, Phone, ShieldCheck, Truck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import DeliveryLoadingScene from '@/components/delivery-loading-scene';
import CountryOutline from '@/components/store/country-outline';
import StatsLedDecoration from '@/components/store/stats-led-decoration';
import { orderUnorderedLast } from '@/lib/product-order';
import { getSiteContactSettings } from '@/lib/site-settings';

const countryDisplayNames = [
  new Intl.DisplayNames(['tr'], { type: 'region' }),
  new Intl.DisplayNames(['en'], { type: 'region' }),
];

function ContactCardLabel({ label, countryCode }: { label: string; countryCode: string | null }) {
  const countryNames = countryCode
    ? countryDisplayNames.map((displayNames) => displayNames.of(countryCode)).filter((name): name is string => Boolean(name))
    : [];
  const matchingCountryName = countryNames.find((name) =>
    label.toLocaleLowerCase('tr-TR').endsWith(name.toLocaleLowerCase('tr-TR')),
  );
  const countryLabel = matchingCountryName ?? (
    countryCode && /^telefon\s*\/\s*whatsapp\s*\/\s*/i.test(label)
      ? label.slice(label.lastIndexOf('/') + 1).trim()
      : undefined
  );

  if (!countryLabel) return <span className="contact-card-label">{label}</span>;

  return (
    <span className="contact-card-label">
      {label.slice(0, -countryLabel.length)}
      <span className="contact-card-country">{label.slice(-countryLabel.length)}</span>
    </span>
  );
}

export default async function HomePage() {
  const [categories, rankedProducts, productCount, stockSummary, settings, contactSettings] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true, parentId: null, showInNavigation: true },
      take: 6,
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.product.findMany({
      where: { isActive: true, isFeatured: true },
      include: { brand: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] } },
    }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.product.aggregate({ where: { isActive: true }, _sum: { stockQuantity: true } }),
    prisma.siteSetting.findMany({
      where: { key: { in: ['stat_products', 'stat_categories', 'stat_stock'] } },
    }),
    getSiteContactSettings(),
  ]);
  const products = orderUnorderedLast(rankedProducts);
  const settingValues = new Map(settings.map((setting) => [setting.key, setting.value]));
  const stats = [
    { label: 'Ürün Çeşidi', caption: 'Aktif ürün kataloğu', value: settingValues.get('stat_products') ?? String(productCount) },
    { label: 'Kategori', caption: 'Ürün grubu', value: settingValues.get('stat_categories') ?? String(categories.length) },
    { label: 'Hazır Stok', caption: 'Mevcut toplam adet', value: settingValues.get('stat_stock') ?? String(stockSummary._sum.stockQuantity ?? 0) },
  ];
  const services = [
    { icon: Truck, title: 'Hızlı Teslimat', detail: 'Türkiye geneline sevkiyat' },
    { icon: ShieldCheck, title: 'Kalite Güvencesi', detail: 'Güvenilir tedarik' },
    { icon: Clock3, title: '7/24 Destek', detail: 'Uzman ekibimiz yanınızda' },
    { icon: Award, title: 'En İyi Fiyat', detail: 'Toptan ve perakende' },
  ];
  const contactCards = [
    ...[...contactSettings.phoneContacts]
      .sort((left, right) => Number(left.countryCode === 'TR') - Number(right.countryCode === 'TR'))
      .flatMap((contact, index) => contact.phone ? [{
        key: `phone-${index}`,
        label: contact.label.trim() || (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`),
        value: contact.phone,
        href: `tel:${contact.phone.replace(/[^\d+]/g, '')}`,
        whatsappHref: contact.whatsappEnabled ? `https://wa.me/${contact.phone.replace(/\D/g, '')}` : undefined,
        countryCode: contact.countryCode,
        icon: Phone,
        external: false,
      }] : []),
    ...contactSettings.emails.flatMap((value, index) => value ? [{
      key: `email-${index}`,
      label: contactSettings.emailLabels[index]?.trim() || (index === 0 ? 'E-posta' : `E-posta ${index + 1}`),
      value,
      href: `mailto:${value}`,
      whatsappHref: undefined,
      countryCode: null,
      icon: Mail,
      external: false,
    }] : []),
  ];

  return (
    <div>
      <section className="hero-section">
        <div className="container-shell hero-grid">
          <div className="hero-copy">
            <p className="eyebrow hero-label"><span />demiraytedarik.com</p>
            <h1><span>İnşaata mı başlıyorsunuz?</span><strong>Tadilat mı yapacaksınız?</strong></h1>
            <p className="hero-description">
              Gelin!<br />İnşaat sürecini baştan sona beraber yürütelim. İhtiyacınız olan tüm malzemeleri uygun fiyata, şeffaf, hızlı ve güven içerisinde birlikte tedarik edelim ve yerine ulaştıralım.
            </p>
            <div className="hero-actions">
              <Link className="button-gold" href="/urunler">Kataloğu Keşfet <ArrowRight size={14} /></Link>
              <Link className="button-outline" href="#iletisim">İLETİŞİME GEÇİN</Link>
            </div>
          </div>
          <div className="hero-visual">
            <div className="hero-stats" aria-label="Güncel katalog bilgileri">
              <StatsLedDecoration />
              {stats.map((stat) => (
                <div className="hero-stat" key={stat.label}>
                  <div><span>{stat.label}</span><small>{stat.caption}</small></div>
                  <strong>{stat.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="delivery-animation" aria-label="Teslimat animasyonu">
        <div className="delivery-animation-shell">
          <DeliveryLoadingScene />
        </div>
      </section>

      <section className="service-strip" aria-label="Hizmet avantajları">
        <div className="container-shell service-grid">
          {services.map(({ icon: Icon, title, detail }) => (
            <div className="service-item" key={title}>
              <span className="service-icon"><Icon size={16} strokeWidth={1.5} /></span>
              <span><strong>{title}</strong><small>{detail}</small></span>
            </div>
          ))}
        </div>
      </section>

      <section className="section-space featured-section">
        <div className="container-shell">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span />Özel Seçkimiz</p>
              <h2>Vitrin Ürünleri</h2>
            </div>
            <Link href="/urunler" className="section-link">Tümünü Gör <ArrowRight size={13} /></Link>
          </div>
          <div className="product-grid">
            {products.map((product, index) => <ProductCard key={product.id} product={product} priority={index === 0} />)}
            {products.length === 0 && <p className="empty-state">Vitrin ürünleri yakında burada.</p>}
          </div>
        </div>
      </section>

      <section className="home-categories">
        <div className="container-shell category-rail">
          <span className="category-rail-label"><Layers3 size={13} /> Malzeme grupları</span>
          {categories.map((category) => (
            <Link key={category.id} href={`/urunler?kategori=${encodeURIComponent(category.slug)}`}>{category.name}<ArrowRight size={11} /></Link>
          ))}
          {categories.length === 0 && <span className="muted-copy">Kategoriler yakında eklenecek.</span>}
          <span className="category-rail-end"><PackageCheck size={13} /></span>
        </div>
      </section>

      <section className="contact-section" id="iletisim" aria-labelledby="contact-heading">
        <div className="container-shell">
          <p className="eyebrow"><span />İLETİŞİM</p>
          <div className="contact-heading">
            <div>
              <h2 id="contact-heading">Bizimle <strong>iletişime geçin</strong></h2>
              <p>Ürün, fiyat ve teslimat hakkında sorularınız için bize ulaşın. En kısa sürede dönüş yapalım.</p>
            </div>
          </div>
          <div className="contact-grid">
            {contactCards.map(({ key, label, value, href, whatsappHref, countryCode, icon: Icon, external }) => (
              <article className={`contact-card${countryCode ? ' contact-card--map' : ''}`} key={key}>
                {countryCode && <CountryOutline countryCode={countryCode} />}
                <Icon className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                <ContactCardLabel label={label} countryCode={countryCode} />
                <a href={href} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>{value}</a>
                {whatsappHref && <a href={whatsappHref} target="_blank" rel="noopener"><MessageCircle size={12} aria-hidden="true" /> WhatsApp&apos;tan yazın</a>}
              </article>
            ))}
            {contactSettings.offices.map((office, index) => {
              const normalizedOfficeName = office.name.toLocaleLowerCase('tr-TR');
              const isIstanbulHeadOffice = normalizedOfficeName.includes('merkez ofis') && normalizedOfficeName.includes('istanbul');
              const directionsUrl = office.mapUrl || (isIstanbulHeadOffice
                ? 'https://maps.app.goo.gl/UKoU1mxwuNXzTURz8'
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.address)}`);
              return (
                <article className="contact-card" key={`office-${index}`}>
                  <MapPin className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span className="contact-card-label">{office.name || 'Adres'}</span>
                  <span className="contact-card-value">{office.address}</span>
                  <a className="contact-directions" href={directionsUrl} target="_blank" rel="noopener">Yol tarifi <ArrowRight size={12} /></a>
                </article>
              );
            })}
          </div>
          {contactSettings.workingHours && <p className="contact-hours"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true" /><span>Çalışma saatleri: {contactSettings.workingHours}</span></p>}
        </div>
      </section>
    </div>
  );
}
