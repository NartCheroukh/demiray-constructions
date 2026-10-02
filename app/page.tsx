import Link from 'next/link';
import { ArrowRight, Award, Clock3, Layers3, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import { orderUnorderedLast } from '@/lib/product-order';

export default async function HomePage() {
  const [categories, rankedProducts, productCount, stockSummary, settings] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true, parentId: null, showInNavigation: true },
      take: 6,
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      include: { brand: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] } },
    }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.product.aggregate({ where: { isActive: true }, _sum: { stockQuantity: true } }),
    prisma.siteSetting.findMany({
      where: { key: { in: ['stat_products', 'stat_categories', 'stat_stock'] } },
    }),
  ]);
  const products = orderUnorderedLast(rankedProducts).slice(0, 3);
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

  return (
    <div>
      <section className="hero-section">
        <div className="container-shell hero-grid">
          <div className="hero-copy">
            <p className="eyebrow"><span />Premium İnşaat Tedariki</p>
            <h1><span>Demiray</span><strong>Construction</strong></h1>
            <p className="hero-description">
              Gelin inşaat sürecinizi baştan sona beraber yürütelim. İhtiyacınız olan tüm malzemeleri şeffaf, hızlı ve güven içinde beraber tedarik edelim.
            </p>
            <div className="hero-actions">
              <Link className="button-gold" href="/urunler">Kataloğu Keşfet <ArrowRight size={14} /></Link>
              <Link className="button-outline" href="/urunler?q=çelik">Çelik Profiller</Link>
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
            <Link key={category.id} href={`/urunler?kategori=${category.slug}`}>{category.name}<ArrowRight size={11} /></Link>
          ))}
          {categories.length === 0 && <span className="muted-copy">Kategoriler yakında eklenecek.</span>}
          <span className="category-rail-end"><PackageCheck size={13} /></span>
        </div>
      </section>
    </div>
  );
}
