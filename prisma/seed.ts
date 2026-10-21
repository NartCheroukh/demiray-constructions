import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

type CategoryDefinition = {
  name: string;
  slug: string;
  legacySlugs?: string[];
  products?: string[];
  children?: CategoryDefinition[];
};

const categoryTree: CategoryDefinition[] = [
  {
    name: 'İş Güvenliği Malzemeleri', slug: 'is-guvenligi-malzemeleri', children: [
      { name: 'Çalışan Güvenliği', slug: 'calisan-guvenligi' },
      { name: 'Çevre Güvenliği', slug: 'cevre-guvenligi' },
    ],
  },
  {
    name: 'Kaba İnşaat Malzemesi', slug: 'kaba-insaat-malzemesi', legacySlugs: ['kontrplak'], children: [
      {
        name: 'Kalıp Malzemeleri', slug: 'kalip-malzemeleri', legacySlugs: ['kalip-kontrplagi'],
        products: ['Playwood', 'Kereste 5x5', 'Kereste 10x10', 'Teleskopik Direk', 'H İskele', 'Tyrot', 'Çiroz', 'Çiri'],
      },
      { name: '2 - İmalat Malzemeleri', slug: 'imalat-malzemeleri', products: ['Çimento', 'Nervürlü Demir', 'İnşaat Teli', 'Tuğla', 'Gazbeton', 'Bims', 'Yapıştırıcı'] },
      { name: '1 - Duvar & Çatı Malzemeleri', slug: 'duvar-cati-malzemeleri', products: ['Kereste', 'Membran', 'Nem Bariyeri', 'Kiremit', 'Baca Tuğlası'] },
    ],
  },
  {
    name: 'İnce İnşaat Malzemesi', slug: 'ince-iscilik-malzemesi', children: [
      { name: '2 - Mantolama Malzemeleri', slug: 'mantolama-malzemeleri', products: ['Taş Yünü', 'EPS', 'XPS'] },
      { name: '3 - Kaplama Malzemeleri', slug: 'kaplama-malzemeleri', products: ['Fiber Sement', 'Tuğla', 'EPS', 'XPS', 'Söve', 'Fuga', 'Seramik', 'Kompozit'] },
      { name: '4 - Alçı Boya Malzemeleri', slug: 'alci-boya-malzemeleri', legacySlugs: ['4-alc-boya-malzemeleri'], products: ['Alçı Sıva', 'Kaba Alçı', 'Saten Alçı', 'Bordex', 'Dış Cephe Boyası'] },
      { name: '5 - Montaj Malzemeleri', slug: 'montaj-malzemeleri', products: ['Pis Su Malzemeleri', 'Temiz Su Malzemeleri', 'Alt Yapı Malzemeleri', 'Elektrik Alt Yapı Malzemeleri', 'PVC Doğrama & Camlar', 'Alüminyum Doğrama & Camlar'] },
    ],
  },
  {
    name: 'Dekorasyon', slug: 'dekorasyon', children: [
      { name: 'Zemin Kaplama', slug: 'zemin-kaplama', products: ['Seramik Kaplama', 'Parke Kaplama'] },
      { name: 'Duvar Kaplama', slug: 'duvar-kaplama', products: ['Kaba & Saten Kaplama'] },
      { name: 'Tesisat Malzemeleri', slug: 'tesisat-malzemeleri' },
      { name: 'Elektrik Tesisat Malzemeleri', slug: 'elektrik-tesisat-malzemeleri' },
      { name: 'Mutfak', slug: 'mutfak' }, { name: 'Kapılar', slug: 'kapilar' },
    ],
  },
  {
    name: 'Hırdavat', slug: 'hirdavat', children: [
      { name: 'El Aletleri', slug: 'el-aletleri', products: ['Dövme Çelik Çekiç & Keskiler', 'Kombine Anahtar & Lokma Takımları', 'Manyetik Profesyonel Su Terazileri'] },
      { name: 'Elektrikli Aletler', slug: 'elektrikli-aletler', products: ['18V Kömürsüz Akülü Darbeli Matkap & Vidalama', 'Ağır Hizmet SDS-Max Kırıcı Delici', 'Elektronik Hız Ayarlı Avuç Taşlama'] },
      { name: 'Bağlantı Elemanları', slug: 'baglanti-elemanlari', products: ['Gömlekli Ağır Yük Çelik Dübelleri', 'Epoksi Ankraj Kimyasal Dübel Kartuşu', '8.8 Kalite Galvanizli Cıvata & Somun Takımları'] },
      { name: 'İş Güvenliği Ekipmanları', slug: 'is-guvenligi-ekipmanlari', products: ['Çerçeveli Havalandırmalı Mühendis Bareti', 'S3 SRC Kompozit Burunlu Su Geçirmez İş Ayakkabısı'] },
    ],
  },
  {
    name: 'Çelik ve Ürünleri', slug: 'celik-ve-urunleri', children: [
      { name: 'Aşık Profilleri', slug: 'asik-profilleri', products: ['Z Profil Galvanizli Çatı Aşığı', 'C Profil Galvanizli Cephe Aşığı', 'Sigma Profil Güçlendirilmiş Aşık Sistemleri'] },
      { name: 'Yapısal Çelik Profiller', slug: 'yapisal-celik-profiller', products: ['HEA & HEB Geniş Başlıklı Çelik Kolon Profilleri', 'IPE & NPI Çelik Kiriş Profilleri', 'NPU Çelik U-Profilleri'] },
      { name: 'Sac ve Levhalar', slug: 'sac-ve-levhalar', products: ['Siyah & DKP Sıcak Haddelenmiş Saclar', 'Sıcak Daldırma Galvanizli Düz Sac Levhalar', 'Gözyaşı & Baklavalı Kaydırmaz Çelik Saclar'] },
      { name: 'Çelik Hasır & Çubuklar', slug: 'celik-hasir-cubuklar', products: ['Q188 - Q335 Donatılı Çelik Hasırlar'] },
    ],
  },
];

function slug(value: string) {
  return value.toLowerCase().replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

async function upsertCategoryTree(
  definition: CategoryDefinition,
  parentId: string | null = null,
  sortOrder = 0,
): Promise<string> {
  let existing = await prisma.category.findUnique({ where: { slug: definition.slug } });
  if (!existing) {
    for (const legacySlug of definition.legacySlugs ?? []) {
      existing = await prisma.category.findUnique({ where: { slug: legacySlug } });
      if (existing) {
        await prisma.category.update({ where: { id: existing.id }, data: { slug: definition.slug } });
        break;
      }
    }
  }
  const category = await prisma.category.upsert({
    where: { slug: definition.slug },
    create: { name: definition.name, slug: definition.slug, parentId, sortOrder, isActive: true, showInNavigation: true },
    update: { name: definition.name, parentId, sortOrder, isActive: true, showInNavigation: true },
  });
  for (const [index, child] of (definition.children ?? []).entries()) {
    await upsertCategoryTree(child, category.id, index + 1);
  }
  return category.id;
}

async function collapseLegacyCategoryChildren(parentId: string, targetCategoryId: string): Promise<void> {
  const children = await prisma.category.findMany({ where: { parentId }, select: { id: true } });
  for (const child of children) {
    await collapseLegacyCategoryChildren(child.id, targetCategoryId);
    await prisma.product.updateMany({ where: { categoryId: child.id }, data: { categoryId: targetCategoryId } });
    await prisma.couponCategory.updateMany({ where: { categoryId: child.id }, data: { categoryId: targetCategoryId } });
    await prisma.category.delete({ where: { id: child.id } });
  }
}

async function seedDevelopmentProducts(definition: CategoryDefinition, categoryId: string): Promise<number> {
  let createdCount = 0;
  for (const name of definition.products ?? []) {
    const existing = await prisma.product.findFirst({
      where: { categoryId, name: { contains: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) continue;

    const productSlug = `dev-${slug(`${definition.slug}-${name}`)}`;
    const productSku = `DEV-${slug(`${definition.slug}-${name}`).toUpperCase()}`.slice(0, 80);
    await prisma.product.create({
      data: {
        name,
        slug: productSlug,
        sku: productSku,
        shortDescription: 'Geliştirme örneği. Resmi fiyat, stok ve ürün kodu DEMİRAY tarafından girilecektir.',
        description: 'Bu katalog kaydı geliştirme amaçlıdır; satışa sunulmuş bir ürün fiyatı veya stok bilgisi değildir.',
        regularPrice: 0.01,
        vatRate: 20,
        stockQuantity: 0,
        lowStockThreshold: 0,
        isActive: true,
        categoryId,
      },
    });
    createdCount += 1;
  }
  return createdCount;
}

async function main() {
  const rootCategoryIds = new Map<string, string>();
  for (const [index, definition] of categoryTree.entries()) {
    rootCategoryIds.set(definition.slug, await upsertCategoryTree(definition, null, index + 1));
  }

  let developmentProductsCreated = 0;
  for (const root of categoryTree) {
    for (const subcategory of root.children ?? []) {
      const category = await prisma.category.findUniqueOrThrow({ where: { slug: subcategory.slug } });
      await collapseLegacyCategoryChildren(category.id, category.id);
      developmentProductsCreated += await seedDevelopmentProducts(subcategory, category.id);
    }
  }
  const product = await prisma.product.findUnique({ where: { slug: 'playwood-hus-agaci-kalip-kontrplaki' } });

  if (process.env.NODE_ENV !== 'production') {
    const passwordHash = await hash(process.env.DEV_ADMIN_PASSWORD ?? 'Nart', 12);
    await prisma.user.upsert({
      where: { email: 'nart@demiray.local' },
      create: { name: 'Nart', email: 'nart@demiray.local', passwordHash, role: 'SUPER_ADMIN', isActive: true },
      update: { name: 'Nart', role: 'SUPER_ADMIN', isActive: true },
    });
  }

  const settings = [
    { key: 'site_name', value: 'DEMİRAY' },
    { key: 'company_name', value: 'Demiraytedarik.com' },
    { key: 'email', value: 'info@demiray.com.tr' },
    { key: 'phone', value: '+90 212 555 12 34' },
    { key: 'whatsapp', value: '+905555555555' },
    { key: 'address', value: 'İstanbul / Türkiye' },
    { key: 'default_vat_rate', value: '20' },
    { key: 'shipping_default', value: '149' },
  ];
  for (const setting of settings) {
    const existing = await prisma.siteSetting.findUnique({ where: { key: setting.key }, select: { key: true } });
    if (!existing) await prisma.siteSetting.create({ data: setting });
  }

  const banners = [
    { title: 'Profesyonel Yapı Malzemelerinde Güvenilir Çözüm', subtitle: 'Mühendislikten tedarike kaliteli ürünler.', ctaText: 'Ürünleri İncele', ctaLink: '/urunler', image: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=1200&q=80', isActive: true, sortOrder: 1 },
    { title: 'Toplu Alım İçin Özel Fiyat', subtitle: 'Kurumsal müşteriler için hızlı teklif desteği.', ctaText: 'Teklif Al', ctaLink: '/iletisim', image: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1200&q=80', isActive: true, sortOrder: 2 },
  ];
  for (const banner of banners) {
    const existing = await prisma.banner.findFirst({ where: { title: banner.title } });
    if (!existing) await prisma.banner.create({ data: banner });
  }

  const defaultCoupon = await prisma.coupon.findUnique({ where: { code: 'DEMIRAY10' }, select: { id: true } });
  if (!defaultCoupon) {
    await prisma.coupon.create({
      data: { code: 'DEMIRAY10', name: 'DEMİRAY 10', type: 'PERCENTAGE', value: 10, minOrderValue: 5000, expireDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 60), isActive: true },
    });
  }

  if (product) {
    const initialMovement = await prisma.inventoryMovement.findFirst({ where: { productId: product.id, type: 'INITIAL', source: 'seed' } });
    if (!initialMovement) {
      await prisma.inventoryMovement.create({ data: { productId: product.id, type: 'INITIAL', quantity: product.stockQuantity, reason: 'Başlangıç stoğu', source: 'seed' } });
    }
  }

  const seededAdmin = await prisma.user.findUnique({ where: { email: 'nart@demiray.local' } });
  if (seededAdmin) {
    const notification = await prisma.notification.findFirst({ where: { userId: seededAdmin.id, title: 'Sistem hazır' } });
    if (!notification) {
      await prisma.notification.create({ data: { userId: seededAdmin.id, title: 'Sistem hazır', message: 'DEMİRAY e-ticaret platformu başarıyla hazırlandı.', type: 'info' } });
    }
  }
  console.log(`Seed complete: ${rootCategoryIds.size} navigation roots; ${developmentProductsCreated} development sample products added; existing business products preserved.`);
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
