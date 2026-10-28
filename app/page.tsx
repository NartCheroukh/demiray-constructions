import Link from 'next/link';
import { ArrowRight, Award, Clock3, Layers3, Mail, MapPin, MessageCircle, PackageCheck, Phone, ShieldCheck, Truck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import DeliveryConfirmation from '@/components/delivery-loading-scene';
import { orderUnorderedLast } from '@/lib/product-order';

const CONTACT = {
  phone: '+90 5XX XXX XX XX',
  whatsapp: '+90 5XX XXX XX XX',
  email: 'info@demiraytedarik.com',
  address: 'Düzce, Türkiye',
  hours: 'Pazartesi - Cumartesi, 08:30 - 18:30',
};

export default async function HomePage() {
  const [categories, rankedProducts, productCount, stockSummary, settings] = await Promise.all([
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
    { label: 'Telefon', value: CONTACT.phone, href: `tel:${CONTACT.phone.replaceAll(' ', '')}`, icon: Phone },
    { label: 'WhatsApp', value: CONTACT.whatsapp, href: `https://wa.me/${CONTACT.whatsapp.replace(/[+\s]/g, '')}`, icon: MessageCircle, external: true },
    { label: 'E-posta', value: CONTACT.email, href: `mailto:${CONTACT.email}`, icon: Mail },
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
          <div className="hero-stats" aria-label="Güncel katalog bilgileri">
            {stats.map((stat) => (
              <div className="hero-stat" key={stat.label}>
                <div><span>{stat.label}</span><small>{stat.caption}</small></div>
                <strong>{stat.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="delivery-animation" aria-label="Teslimat animasyonu">
        <div className="container-shell delivery-animation-shell">
          <svg className="delivery-scene" viewBox="0 0 1000 170" role="img" aria-labelledby="delivery-title delivery-description">
            <title id="delivery-title">Tedarik ve teslimat</title>
            <desc id="delivery-description">Fabrikalar malzeme üretir; kutular sepete, minibüse ve depoya taşınır.</desc>
            <defs>
              <linearGradient id="delivery-box-fill" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="#d4b05a" stopOpacity=".2" />
                <stop offset="1" stopColor="#d4b05a" stopOpacity=".06" />
              </linearGradient>
            </defs>
            <path className="delivery-road" d="M248 143H982" />
            <path className="delivery-road-marking" d="M248 143H982" />

            <g className="delivery-factory delivery-factory-one" transform="translate(18 69)">
              <path d="M0 40V12h5V3l8 9h3V3l8 9h3V3l8 9h11V40z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1.1" />
              <path d="M39 12 41-5h5l4 17z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1" />
              <g className="delivery-smoke"><path d="M42-7c-3-3 3-4 0-7s3-4 0-7m5 14c-3-3 3-4 0-7s3-4 0-7" fill="none" stroke="#d4b05a" strokeWidth=".8" /></g>
              <path d="M4 23h13v17H4z" fill="none" stroke="#a98e4f" strokeWidth=".8" />
              <path d="M4 28h13m-13 6h13" stroke="#a98e4f" strokeWidth=".7" />
              <g className="delivery-windows" fill="#d4b05a" fillOpacity=".06" stroke="#a98e4f" strokeWidth=".65">
                <path d="M23 24h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4z" />
              </g>
            </g>
            <g className="delivery-factory delivery-factory-two" transform="translate(78 74) scale(.88)">
              <path d="M0 40V12h5V3l8 9h3V3l8 9h3V3l8 9h11V40z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1.1" />
              <path d="M39 12 41-5h5l4 17z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1" />
              <g className="delivery-smoke delivery-smoke-delayed"><path d="M42-7c-3-3 3-4 0-7s3-4 0-7m5 14c-3-3 3-4 0-7s3-4 0-7" fill="none" stroke="#d4b05a" strokeWidth=".8" /></g>
              <path d="M4 23h13v17H4z" fill="none" stroke="#a98e4f" strokeWidth=".8" />
              <path d="M4 28h13m-13 6h13" stroke="#a98e4f" strokeWidth=".7" />
              <g className="delivery-windows" fill="#d4b05a" fillOpacity=".06" stroke="#a98e4f" strokeWidth=".65">
                <path d="M23 24h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4z" />
              </g>
            </g>
            <g className="delivery-factory delivery-factory-three" transform="translate(136 68) scale(.94)">
              <path d="M0 40V12h5V3l8 9h3V3l8 9h3V3l8 9h11V40z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1.1" />
              <path d="M39 12 41-5h5l4 17z" fill="#d4b05a" fillOpacity=".06" stroke="#d4b05a" strokeWidth="1" />
              <g className="delivery-smoke"><path d="M42-7c-3-3 3-4 0-7s3-4 0-7m5 14c-3-3 3-4 0-7s3-4 0-7" fill="none" stroke="#d4b05a" strokeWidth=".8" /></g>
              <path d="M4 23h13v17H4z" fill="none" stroke="#a98e4f" strokeWidth=".8" />
              <path d="M4 28h13m-13 6h13" stroke="#a98e4f" strokeWidth=".7" />
              <g className="delivery-windows" fill="#d4b05a" fillOpacity=".06" stroke="#a98e4f" strokeWidth=".65">
                <path d="M23 24h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4zm4 0h4v9h-4z" />
              </g>
            </g>

            <path className="delivery-conveyor" d="M176 114H265m-82 3v-3m14 3v-3m14 3v-3m14 3v-3m14 3v-3m14 3v-3m14 3v-3" />
            <g transform="translate(63 105)"><g className="delivery-product product-one"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" /></g></g>
            <g transform="translate(124 105)"><g className="delivery-product product-two"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" /></g></g>
            <g transform="translate(183 105)"><g className="delivery-product product-three"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" /></g></g>
            <g transform="translate(63 105)"><g className="delivery-product product-four"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" /></g></g>
            <g transform="translate(124 105)"><g className="delivery-product product-five"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" /></g></g>

            <g transform="translate(264 102)">
              <g className="delivery-cart">
                <path d="M0 0h6l6 26h30l8-19H10" fill="none" stroke="#d4b05a" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="M12 11h34l-5 13H15z" fill="#d4b05a" fillOpacity=".06" stroke="#a98e4f" strokeWidth=".9" />
                <circle cx="19" cy="30" r="3" fill="#0a0a08" stroke="#d4b05a" strokeWidth="1.1" /><circle cx="39" cy="30" r="3" fill="#0a0a08" stroke="#d4b05a" strokeWidth="1.1" />
                <g className="delivery-cart-load">
                  <rect x="16" y="5" width="9" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" />
                  <rect x="26" y="5" width="9" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" />
                  <rect x="36" y="5" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" />
                  <rect x="20" y="-3" width="9" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" />
                  <rect x="30" y="-3" width="9" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".8" />
                </g>
              </g>
            </g>
            <g transform="translate(280 107)"><g className="delivery-cart-transfer transfer-one"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(290 107)"><g className="delivery-cart-transfer transfer-two"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(300 107)"><g className="delivery-cart-transfer transfer-three"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(285 99)"><g className="delivery-cart-transfer transfer-four"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(295 99)"><g className="delivery-cart-transfer transfer-five"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>

            <g transform="translate(378 0)">
              <g className="delivery-van">
                <g className="delivery-van-body">
                <path d="M0 127V94q0-5 5-5h76q8 0 12 7l13 17v14H0z" fill="#10100e" stroke="#d4b05a" strokeWidth="1.4" strokeLinejoin="round" />
                <path d="m82 93 7 2 10 14H82z" fill="#d4b05a" fillOpacity=".06" stroke="#a98e4f" strokeWidth=".9" />
                <path d="M77 96h5v12h-5zm3 15h17m-97 5h5m91 7h10M77 111v12" fill="none" stroke="#b99a52" strokeWidth=".9" />
                <path d="M0 127h5m96 0h11" stroke="#d4b05a" strokeWidth="1.7" strokeLinecap="round" />
                <g className="delivery-van-cargo">
                  <rect x="5" y="119" width="8" height="6" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                  <rect x="14" y="119" width="8" height="6" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                  <rect x="23" y="119" width="8" height="6" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                  <rect x="9" y="111" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                  <rect x="18" y="111" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                </g>
                <text x="40" y="113" textAnchor="middle" fill="#d4b05a" fillOpacity="1" fontSize="10.5" fontWeight="700" letterSpacing="1.45" fontFamily="Arial, sans-serif">DEMİRAY</text>
                <g className="delivery-van-wheels">
                  <g transform="translate(20 129)"><g className="delivery-wheel"><circle r="5" fill="#0a0a08" stroke="#aaa79e" strokeWidth="1.2" /><circle r="1.3" fill="#d4b05a" /><path d="M0-3.5v7m-3.5-3.5h7" stroke="#aaa79e" strokeWidth=".6" /></g></g>
                  <g transform="translate(88 129)"><g className="delivery-wheel"><circle r="5" fill="#0a0a08" stroke="#aaa79e" strokeWidth="1.2" /><circle r="1.3" fill="#d4b05a" /><path d="M0-3.5v7m-3.5-3.5h7" stroke="#aaa79e" strokeWidth=".6" /></g></g>
                  </g>
                </g>
              </g>
            </g>

            <g transform="translate(378 113)"><g className="delivery-depot-transfer transfer-one"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(388 113)"><g className="delivery-depot-transfer transfer-two"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(398 113)"><g className="delivery-depot-transfer transfer-three"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(383 104)"><g className="delivery-depot-transfer transfer-four"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>
            <g transform="translate(393 104)"><g className="delivery-depot-transfer transfer-five"><rect width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" /></g></g>

            <g className="delivery-depot">
              <path d="M868 93h104v42H868z" fill="#0e0e0c" stroke="#d4b05a" strokeWidth="1.2" />
              <path d="m864 93 8-7h96l8 7" fill="none" stroke="#d4b05a" strokeWidth="1.2" />
              <text x="920" y="103" textAnchor="middle" fill="#d4b05a" fontSize="5.5" letterSpacing="1.5" fontFamily="monospace">DEPO</text>
              <path d="M885 108h69v27h-69z" fill="#090907" stroke="#a98e4f" strokeWidth=".9" />
              <g className="delivery-shutter">
                <path d="M888 112h63m-63 4h63m-63 4h63m-63 4h63m-63 4h63m-63 4h63" stroke="#a98e4f" strokeWidth=".8" />
              </g>
              <g className="delivery-depot-stock">
                <rect x="891" y="124" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                <rect x="900" y="124" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                <rect x="909" y="124" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                <rect x="896" y="116" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
                <rect x="905" y="116" width="8" height="7" fill="url(#delivery-box-fill)" stroke="#d4b05a" strokeWidth=".7" />
              </g>
            </g>
            <DeliveryConfirmation />
          </svg>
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
            {contactCards.map(({ label, value, href, icon: Icon, external }) => (
              <article className="contact-card" key={label}>
                <Icon className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
                <span className="contact-card-label">{label}</span>
                <a href={href} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>{value}</a>
              </article>
            ))}
            <article className="contact-card">
              <MapPin className="contact-card-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
              <span className="contact-card-label">Adres</span>
              <span className="contact-card-value">{CONTACT.address}</span>
              <a className="contact-directions" href="https://www.google.com/maps/search/?api=1&query=D%C3%BCzce" target="_blank" rel="noopener">Yol tarifi <ArrowRight size={12} /></a>
            </article>
          </div>
          <p className="contact-hours"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true" /><span>Çalışma saatleri: {CONTACT.hours}</span></p>
        </div>
      </section>
    </div>
  );
}
