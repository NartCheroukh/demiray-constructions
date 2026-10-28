import Link from 'next/link';
import { ArrowRight, Award, Clock3, Layers3, Mail, MapPin, MessageCircle, PackageCheck, Phone, ShieldCheck, Truck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import DeliveryLoadingScene from '@/components/delivery-loading-scene';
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
          <div className="hero-visual">
            <div className="hero-stats" aria-label="Güncel katalog bilgileri">
              {stats.map((stat) => (
                <div className="hero-stat" key={stat.label}>
                  <div><span>{stat.label}</span><small>{stat.caption}</small></div>
                  <strong>{stat.value}</strong>
                </div>
              ))}
            </div>
            <section className="delivery-animation" aria-label="Teslimat animasyonu">
              <div className="delivery-animation-shell">
                <DeliveryLoadingScene />
              </div>
            </section>
          </div>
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
