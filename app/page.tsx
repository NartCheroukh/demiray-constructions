import { structuredData } from '@/lib/storefront-navigation';
import { directionsLink } from '@/lib/store-input';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, BrickWall, Building2, ClipboardList, Clock3, DraftingCompass, FileText, HandCoins, HardHat, Headset, House, Layers3, Mail, MapPin, MessageCircle, PackageCheck, Phone, ShieldCheck, Truck, Wrench, type LucideIcon } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard, { productCardSelect } from '@/components/store/product-card';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import DeliveryLoadingScene from '@/components/delivery-loading-scene';
import CountryOutline from '@/components/store/country-outline';
import { orderUnorderedLast } from '@/lib/product-order';
import { getSiteContactSettings } from '@/lib/site-settings';
import { getPhoneHref, getWhatsAppHref, sortPhoneContactsByRegion } from '@/lib/contact-links';
import LocaleText from '@/components/store/locale-text';
import heroScene from '@/public/images/home/hero-demiray.webp';
import LiquidGlass from '@/components/store/liquid-glass';
import HomeScrollReveal from '@/components/store/home-scroll-reveal';
import GoldDust from '@/components/gold-dust';

const categoryIcons: Record<string, LucideIcon> = {
  'proje-yonetimi': DraftingCompass,
  'is-guvenligi-ekipmanlari': HardHat,
  'kaba-insaat-malzemesi': BrickWall,
  'ince-iscilik-malzemesi': Layers3,
  dekorasyon: House,
  hirdavat: Wrench,
  'celik-ve-urunleri': Building2,
};

const categoryOrder = [
  'proje-yonetimi',
  'is-guvenligi-ekipmanlari',
  'kaba-insaat-malzemesi',
  'ince-iscilik-malzemesi',
  'dekorasyon',
  'hirdavat',
  'celik-ve-urunleri',
];

const categoryImages: Record<string, { src: string; position: string }> = {
  'proje-yonetimi': { src: '/images/categories/proje-yonetimi-editorial.webp', position: '50% 50%' },
  'is-guvenligi-ekipmanlari': { src: '/images/categories/is-guvenligi-ekipmanlari-editorial.webp', position: '50% 50%' },
  'kaba-insaat-malzemesi': { src: '/images/categories/kaba-insaat-malzemesi-editorial.webp', position: '50% 60%' },
  'ince-iscilik-malzemesi': { src: '/images/categories/ince-iscilik-malzemesi-editorial.webp', position: '50% 60%' },
  dekorasyon: { src: '/images/categories/dekorasyon-editorial.webp', position: '50% 55%' },
  hirdavat: { src: '/images/categories/hirdavat-editorial.webp', position: '50% 35%' },
  'celik-ve-urunleri': { src: '/images/categories/celik-ve-urunleri-editorial.webp', position: '50% 50%' },
};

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
  const fallbackCountryLabel =
    countryCode && /^telefon\s*\/\s*whatsapp\s*\/\s*/i.test(label)
      ? label.slice(label.lastIndexOf('/') + 1).trim()
      : undefined;
  const sourceCountryLabel = matchingCountryName ?? fallbackCountryLabel;
  if (!sourceCountryLabel) return <span className="contact-card-label">{label}</span>;

  const countryLabel = countryCode === 'US' ? 'USA' : sourceCountryLabel;
  const labelPrefix = countryCode === 'US' && fallbackCountryLabel
    ? label.slice(0, label.lastIndexOf('/') + 1)
    : label.slice(0, -sourceCountryLabel.length);

  return (
    <span className="contact-card-label">
      <LocaleText>{labelPrefix}</LocaleText>
      <span className="contact-card-country">{countryLabel}</span>
    </span>
  );
}

export const metadata = {
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Demiray Tedarik | Yapı Malzemeleri ve Çelik Ürünleri',
    description: 'Yapı malzemeleri, çelik ve hırdavat ürünlerini inceleyin ve teklif alın.',
    url: 'https://demiraytedarik.com/', siteName: 'Demiray Tedarik', type: 'website',
  },
};

export default async function HomePage() {
  const [categoryRecords, rankedProducts, productCount, contactSettings] = await Promise.all([
    getActiveCategoryRecords(),
    prisma.product.findMany({
      where: { isActive: true, isFeatured: true, sku: { not: { startsWith: 'DEV-' } } },
      select: productCardSelect,
    }),
    prisma.product.count({ where: { isActive: true, sku: { not: { startsWith: 'DEV-' } } } }),
    getSiteContactSettings({ useDefaultAddress: false }),
  ]);
  const categories = categoryRecords.filter((category) => category.parentId === null && category.showInNavigation);
  const categoryCount = categories.length;
  const products = orderUnorderedLast(rankedProducts);
  const categoryPositions = new Map(categoryOrder.map((slug, index) => [slug, index]));
  const cardCategories = [...categories].sort((a, b) =>
    (categoryPositions.get(a.slug) ?? categoryOrder.length) - (categoryPositions.get(b.slug) ?? categoryOrder.length),
  );
  const stats = [
    { label: 'Ürün Çeşidi', caption: 'Aktif ürün kataloğu', value: productCount, icon: PackageCheck },
    { label: 'Kategori', caption: 'Ürün grubu', value: categoryCount, icon: Layers3 },
  ];
  const services = [
    { icon: Truck, title: 'Hızlı Teslimat', detail: 'Türkiye genelinde güvenilir teslimat.' },
    { icon: ShieldCheck, title: 'Güvenilir Tedarik', detail: 'Kaliteli ve güvenilir inşaat malzemeleri.' },
    { icon: HandCoins, title: 'Uygun Fiyat', detail: 'Şeffaf ve rekabetçi fiyatlandırma.' },
    { icon: Headset, title: 'Uzman Destek', detail: 'Projelerinizde ihtiyaç duyduğunuz desteğe ulaşın.' },
  ];
  const steps = [
    { icon: ClipboardList, title: 'İhtiyacınızı Belirtin', detail: 'İhtiyaçlarınızı ve projenizin detaylarını bizimle paylaşın.' },
    { icon: FileText, title: 'Teklifimizi Alın', detail: 'Ekibimiz ihtiyaçlarınıza uygun teklif için sizinle iletişime geçsin.' },
    { icon: PackageCheck, title: 'Tedarik Edelim', detail: 'Üzerinde anlaşılan malzemelerin tedarikini planlayalım.' },
    { icon: Truck, title: 'Kapınıza Ulaştıralım', detail: 'Teslimat ayrıntılarını sizinle birlikte belirleyelim.' },
  ];
  const contactCards = [
    ...sortPhoneContactsByRegion(contactSettings.phoneContacts)
      .flatMap((contact, index) => contact.phone ? [{
        key: `phone-${index}`,
        label: contact.label.trim() || (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`),
        value: contact.phone,
        href: getPhoneHref(contact),
        whatsappHref: getWhatsAppHref(contact) ?? undefined,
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData({
        '@context': 'https://schema.org', '@graph': [
          { '@type': 'Organization', '@id': 'https://demiraytedarik.com/#organization',
            name: 'Demiray Tedarik', url: 'https://demiraytedarik.com/', logo: 'https://demiraytedarik.com/demiray-logo.svg' },
          { '@type': 'WebSite', name: 'Demiray Tedarik', url: 'https://demiraytedarik.com/',
            publisher: { '@id': 'https://demiraytedarik.com/#organization' } },
        ],
      }) }} />
      <HomeScrollReveal />
      <section className="hero-section">
        <div className="container-shell hero-grid">
          <div className="hero-copy">
            <p className="eyebrow hero-label"><span />demiraytedarik.com</p>
            <h1><span><LocaleText>İnşaata mı başlıyorsunuz?</LocaleText></span><strong><LocaleText>Tadilat mı yapacaksınız?</LocaleText></strong></h1>
            <div className="hero-description space-y-2">
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İnşaat sürecini baştan sona birlikte yürütelim.</LocaleText></p>
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İhtiyacınız olan tüm malzemeleri uygun fiyatlarla, şeffaf, hızlı ve güvenilir bir şekilde birlikte tedarik edelim ve istediğiniz yere ulaştıralım.</LocaleText></p>
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İhtiyacınız olan tüm imalat ustalarını sizin adınıza organize edelim ve sizlerle buluşturalım.</LocaleText></p>
            </div>
            <div className="hero-actions">
              <LiquidGlass as={Link} className="button-gold liquid-glass-cta" href="/urunler"><LocaleText>Kataloğu Keşfet</LocaleText> <ArrowRight size={14} /></LiquidGlass>
              <LiquidGlass as={Link} className="button-outline liquid-glass-cta" href="#iletisim"><LocaleText>İletişime geçin</LocaleText></LiquidGlass>
            </div>
          </div>
          <div className="hero-visual">
            <div className="hero-scene" role="img" aria-label="Mimari inşaat sahnesi">
              <Image
                className="hero-scene-image"
                src={heroScene}
                alt=""
                fill
                priority
                quality={90}
                sizes="(max-width: 760px) 100vw, 63vw"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="catalog-overview" aria-label="Güncel katalog bilgileri">
        <div className="container-shell catalog-overview-inner">
          <div className="catalog-overview-copy">
            <p className="eyebrow"><span /><LocaleText>Tedarik kataloğu</LocaleText></p>
            <p><LocaleText>Projenizin tüm aşamalarında ihtiyaç duyduğunuz yapı malzemeleri tek katalogda.</LocaleText></p>
          </div>
          <div className="catalog-overview-stats">
            {stats.map(({ label, caption, value, icon: Icon }) => (
              <div className="catalog-overview-stat" key={label}>
                <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                <div>
                  <strong>{value.toLocaleString('tr-TR')}</strong>
                  <span><LocaleText>{label}</LocaleText></span>
                  <small><LocaleText>{caption}</LocaleText></small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="home-category-cards" aria-label="Ürün kategorileri">
        <div className="container-shell">
          <div className="home-category-heading" data-scroll-reveal>
            <div>
              <p className="eyebrow"><span /><LocaleText>Ürün Grupları</LocaleText></p>
              <h2><LocaleText>İhtiyacınıza göre keşfedin</LocaleText></h2>
            </div>
            <Link href="/urunler" className="section-link"><LocaleText>Tüm ürünler</LocaleText> <ArrowRight size={13} /></Link>
          </div>
        </div>
        <div className="home-category-cards-inner">
          {cardCategories.map((category) => {
            const Icon = categoryIcons[category.slug] ?? Layers3;
            const image = categoryImages[category.slug];
            return (
              <Link className="home-category-card" key={category.id} href={category.slug === 'proje-yonetimi' ? '/proje-yonetimi' : `/kategori/${encodeURIComponent(category.slug)}`} prefetch={false} data-scroll-reveal>
                <span className="home-category-card-frame">
                  {image && (
                    <Image
                      className="home-category-card-image"
                      src={image.src}
                      alt=""
                      fill
                      sizes="(max-width: 460px) calc(100vw - 32px), (max-width: 760px) calc((100vw - 44px) / 2), (max-width: 1100px) calc((100vw - 84px) / 4), (max-width: 1288px) calc((100vw - 120px) / 7), 167px"
                      style={{ objectPosition: image.position }}
                    />
                  )}
                  <span className="home-category-card-content">
                    {!image && <Icon className="home-category-card-icon" size={28} strokeWidth={1.35} aria-hidden="true" />}
                    <span className="home-category-card-name"><LocaleText>{category.name}</LocaleText></span>
                    <ArrowRight className="home-category-card-arrow" size={15} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                </span>
              </Link>
            );
          })}
          {cardCategories.length === 0 && <span className="muted-copy"><LocaleText>Kategoriler yakında eklenecek.</LocaleText></span>}
        </div>
      </section>

      <section className="service-strip" aria-label="Hizmet avantajları">
        <div className="container-shell service-grid">
          {services.map(({ icon: Icon, title, detail }) => (
            <div className="service-item" key={title}>
              <span className="service-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.4} /></span>
              <span><strong><LocaleText>{title}</LocaleText></strong><small><LocaleText>{detail}</LocaleText></small></span>
            </div>
          ))}
        </div>
      </section>

      <section className="section-space featured-section" id="vitrin-urunleri">
        <div className="container-shell">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span /><LocaleText>Özel Seçkimiz</LocaleText></p>
              <h2><LocaleText>Vitrin Ürünleri</LocaleText></h2>
            </div>
            <Link href="/urunler" className="section-link"><LocaleText>Tümünü Gör</LocaleText> <ArrowRight size={13} /></Link>
          </div>
          <div className="product-grid">
            {products.map((product, index) => <ProductCard key={product.id} product={product} priority={index === 0} />)}
            {products.length === 0 && <p className="empty-state"><LocaleText>Vitrin ürünleri yakında burada.</LocaleText></p>}
          </div>
        </div>
      </section>

      <div className="delivery-animation">
        <div className="delivery-animation-shell">
          <DeliveryLoadingScene />
        </div>
      </div>

      <section className="home-categories">
        <div className="container-shell category-rail">
          <span className="category-rail-label"><Layers3 size={13} /> <LocaleText>Malzeme grupları</LocaleText></span>
          {categories.slice(0, 6).map((category) => (
            <Link key={category.id} href={category.slug === 'proje-yonetimi' ? '/proje-yonetimi' : `/kategori/${encodeURIComponent(category.slug)}`}><LocaleText>{category.name}</LocaleText><ArrowRight size={11} /></Link>
          ))}
          {categories.length === 0 && <span className="muted-copy"><LocaleText>Kategoriler yakında eklenecek.</LocaleText></span>}
          <span className="category-rail-end"><PackageCheck size={13} /></span>
        </div>
      </section>

      <section className="home-process" aria-labelledby="home-process-heading">
        <GoldDust />
        <div className="container-shell">
          <div className="home-process-heading">
            <p className="eyebrow"><span /><LocaleText>Birlikte Çalışalım</LocaleText></p>
            <h2 id="home-process-heading"><LocaleText>Nasıl Çalışıyoruz</LocaleText></h2>
          </div>
          <ol className="home-process-grid">
            {steps.map(({ icon: Icon, title, detail }, index) => (
              <li className="home-process-step" key={title}>
                <span className="home-process-icon" aria-hidden="true"><Icon size={25} strokeWidth={1.35} /></span>
                <div>
                  <h3><LocaleText>{title}</LocaleText></h3>
                  <p><LocaleText>{detail}</LocaleText></p>
                </div>
                {index < steps.length - 1 && <ArrowRight className="home-process-arrow" size={19} strokeWidth={1.3} aria-hidden="true" />}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="contact-section" id="iletisim" aria-labelledby="contact-heading">
        <div className="container-shell">
          <p className="eyebrow"><span /><LocaleText>İLETİŞİM</LocaleText></p>
          <div className="contact-heading">
            <div>
              <h2 id="contact-heading"><LocaleText>Bizimle</LocaleText> <strong><LocaleText>iletişime geçin</LocaleText></strong></h2>
              <p><LocaleText>Ürün, fiyat ve teslimat hakkında sorularınız için bize ulaşın. En kısa sürede dönüş yapalım.</LocaleText></p>
            </div>
          </div>
          <div className="contact-grid">
            {contactCards.map(({ key, label, value, href, whatsappHref, countryCode, icon: Icon, external }) => (
              <article className={`contact-card${countryCode ? ' contact-card--map' : ''}`} key={key}>
                {countryCode && <CountryOutline countryCode={countryCode} />}
                <Icon className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                <ContactCardLabel label={label} countryCode={countryCode} />
                <a href={href} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>{value}</a>
                {whatsappHref && <a href={whatsappHref} target="_blank" rel="noopener"><MessageCircle size={12} aria-hidden="true" /> <LocaleText>WhatsApp&apos;tan yazın</LocaleText></a>}
              </article>
            ))}
            {contactSettings.offices.map((office, index) => {
              // Legacy office settings only contain a city. Use the existing Istanbul map pin.
              const istanbulHQ = office.name.toLocaleLowerCase('tr-TR').includes('merkez ofis')
                && /^istanbul(?:\s*[,/]\s*türkiye)?$/.test(office.address.trim().toLocaleLowerCase('tr-TR'));
              const directionsUrl = directionsLink(istanbulHQ ? '41.0321412,28.9421947' : office.address, office.mapUrl);
              return (
                <article className="contact-card" key={`office-${index}`}>
                  <MapPin className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span className="contact-card-label"><LocaleText>{office.name || 'Adres'}</LocaleText></span>
                  <span className="contact-card-value">{office.address}</span>
                  {directionsUrl && <a className="contact-directions" href={directionsUrl} target="_blank" rel="noopener"><LocaleText>Yol tarifi</LocaleText> <ArrowRight size={12} /></a>}
                </article>
              );
            })}
          </div>
          {contactSettings.workingHours && <p className="contact-hours"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true" /><span><LocaleText>Çalışma saatleri</LocaleText>: {contactSettings.workingHours}</span></p>}
        </div>
      </section>
    </div>
  );
}
