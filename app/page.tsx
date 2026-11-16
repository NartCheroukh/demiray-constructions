import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, BrickWall, Building2, ChevronsDown, ClipboardList, Clock3, DraftingCompass, FileText, HandCoins, HardHat, Headset, House, Layers3, Mail, MapPin, MessageCircle, PackageCheck, Phone, ShieldCheck, Truck, Wrench, type LucideIcon } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import DeliveryLoadingScene from '@/components/delivery-loading-scene';
import CountryOutline from '@/components/store/country-outline';
import { orderUnorderedLast } from '@/lib/product-order';
import { getSiteContactSettings } from '@/lib/site-settings';
import LocaleText from '@/components/store/locale-text';
import CategoryCardLight from '@/components/store/category-card-light';
import heroScene from '@/public/images/home/hero-demiray-hq.png';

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
      <LocaleText>{label.slice(0, -countryLabel.length)}</LocaleText>
      <span className="contact-card-country">{label.slice(-countryLabel.length)}</span>
    </span>
  );
}

export default async function HomePage() {
  const [categories, rankedProducts, productCount, categoryCount, contactSettings] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true, parentId: null, showInNavigation: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.product.findMany({
      where: { isActive: true, isFeatured: true },
      include: { brand: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] } },
    }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.category.count({ where: { isActive: true, parentId: null, showInNavigation: true } }),
    getSiteContactSettings(),
  ]);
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
            <h1><span><LocaleText>İnşaata mı başlıyorsunuz?</LocaleText></span><strong><LocaleText>Tadilat mı yapacaksınız?</LocaleText></strong></h1>
            <div className="hero-description space-y-2">
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İnşaat sürecini baştan sona birlikte yürütelim.</LocaleText></p>
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İhtiyacınız olan tüm malzemeleri uygun fiyatlarla, şeffaf, hızlı ve güvenilir bir şekilde birlikte tedarik edelim ve istediğiniz yere ulaştıralım.</LocaleText></p>
              <p><strong><LocaleText>Gelin...</LocaleText></strong>{' '}<LocaleText>İhtiyacınız olan tüm imalat ustalarını sizin adınıza organize edelim ve sizlerle buluşturalım.</LocaleText></p>
            </div>
            <div className="hero-actions">
              <Link className="button-gold" href="/urunler"><LocaleText>Kataloğu Keşfet</LocaleText> <ArrowRight size={14} /></Link>
              <Link className="button-outline" href="#iletisim"><LocaleText>İLETİŞİME GEÇİN</LocaleText></Link>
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
                quality={100}
                sizes="(max-width: 760px) 100vw, 63vw"
                unoptimized
              />
              <svg className="hero-blueprint" viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true">
                <path d="M330 292V110L456 62L616 98V292M330 110L485 145L616 98M456 62V245M485 145V316M330 168L485 201L616 155M330 225L485 257L616 213M370 96V301M410 80V310M530 128V307M575 111V297" />
                <path d="M312 307L489 337L630 304M315 92L455 39L628 80M308 104V325M629 82V321M445 31V52M449 337V352M315 325L450 352L630 321" />
                <path d="M342 310h18M400 320h18M530 322h18M590 309h18M302 165h16M622 155h16M302 225h16M622 213h16" />
              </svg>
            </div>
            <div className="hero-stats" aria-label="Güncel katalog bilgileri">
              {stats.map(({ label, caption, value, icon: Icon }) => (
                <div className="hero-stat" key={label}>
                  <span className="hero-stat-icon" aria-hidden="true"><Icon size={21} strokeWidth={1.4} /></span>
                  <div><span><LocaleText>{label}</LocaleText></span><small><LocaleText>{caption}</LocaleText></small></div>
                  <strong>{value.toLocaleString('tr-TR')}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="home-category-cards" aria-label="Ürün kategorileri">
        <CategoryCardLight>
          {cardCategories.map((category) => {
            const Icon = categoryIcons[category.slug] ?? Layers3;
            return (
              <Link className="home-category-card" key={category.id} href={`/kategori/${encodeURIComponent(category.slug)}`} prefetch={false}>
                <span className="home-category-card-frame">
                  <span className="home-category-card-content">
                    <Icon className="home-category-card-icon" size={36} strokeWidth={1.35} aria-hidden="true" />
                    <span className="home-category-card-name"><LocaleText>{category.name}</LocaleText></span>
                    <ArrowRight className="home-category-card-arrow" size={15} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                </span>
              </Link>
            );
          })}
          {cardCategories.length === 0 && <span className="muted-copy"><LocaleText>Kategoriler yakında eklenecek.</LocaleText></span>}
        </CategoryCardLight>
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

      <div className="home-gold-waves">
        <svg viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-40 14 C180 78 260 170 520 112 S900 52 1080 91 S1300 111 1480 15" />
          <path d="M-40 20 C180 86 260 165 520 117 S900 61 1080 96 S1300 113 1480 24" />
          <path d="M-40 27 C180 92 275 166 530 120 S900 69 1080 101 S1300 118 1480 32" />
          <path d="M-40 2 C160 56 270 157 505 104 S900 42 1080 84 S1300 100 1480 3" />
          <path d="M-40 35 C190 100 285 171 540 125 S900 77 1080 106 S1300 121 1480 42" />
          <path d="M-40 42 C190 107 285 174 540 130 S900 85 1080 111 S1300 128 1480 50" />
        </svg>
        <a className="home-waves-next" href="#vitrin-urunleri"><ChevronsDown size={20} aria-hidden="true" /><span className="visually-hidden"><LocaleText>Vitrin Ürünleri</LocaleText></span></a>
      </div>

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
            <Link key={category.id} href={`/urunler?kategori=${encodeURIComponent(category.slug)}`}><LocaleText>{category.name}</LocaleText><ArrowRight size={11} /></Link>
          ))}
          {categories.length === 0 && <span className="muted-copy"><LocaleText>Kategoriler yakında eklenecek.</LocaleText></span>}
          <span className="category-rail-end"><PackageCheck size={13} /></span>
        </div>
      </section>

      <section className="home-process" aria-labelledby="home-process-heading">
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
              const normalizedOfficeName = office.name.toLocaleLowerCase('tr-TR');
              const isIstanbulHeadOffice = normalizedOfficeName.includes('merkez ofis') && normalizedOfficeName.includes('istanbul');
              const directionsUrl = office.mapUrl || (isIstanbulHeadOffice
                ? 'https://maps.app.goo.gl/UKoU1mxwuNXzTURz8'
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.address)}`);
              return (
                <article className="contact-card" key={`office-${index}`}>
                  <MapPin className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span className="contact-card-label"><LocaleText>{office.name || 'Adres'}</LocaleText></span>
                  <span className="contact-card-value">{office.address}</span>
                  <a className="contact-directions" href={directionsUrl} target="_blank" rel="noopener"><LocaleText>Yol tarifi</LocaleText> <ArrowRight size={12} /></a>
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
