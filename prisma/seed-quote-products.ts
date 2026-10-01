import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const legacyDevSampleSlugs = [
  'dev-kalip-malzemeleri-kereste-5x5',
  'dev-kalip-malzemeleri-kereste-10x10',
  'dev-kalip-malzemeleri-teleskopik-direk',
  'dev-kalip-malzemeleri-h-iskele',
  'dev-kalip-malzemeleri-tyrot',
  'dev-kalip-malzemeleri-ciroz',
  'dev-kalip-malzemeleri-ciri',
  'dev-imalat-malzemeleri-cimento',
  'dev-imalat-malzemeleri-nervurlu-demir',
  'dev-imalat-malzemeleri-insaat-teli',
  'dev-imalat-malzemeleri-tugla',
  'dev-imalat-malzemeleri-gazbeton',
  'dev-imalat-malzemeleri-bims',
  'dev-imalat-malzemeleri-yapistirici',
];

type NewProductDefinition = {
  name: string;
  slug: string;
  sku: string;
  categorySlug: string;
};

const newQuoteOnlyProducts: NewProductDefinition[] = [
  { name: 'Kereste', slug: 'kereste', sku: 'DEMIRAY-KERESTE', categorySlug: 'kalip-malzemeleri' },
  { name: 'Teleskopik Direk', slug: 'teleskopik-direk', sku: 'DEMIRAY-TELESKOPIK-DIREK', categorySlug: 'kalip-malzemeleri' },
  { name: 'H Tipi Kalıp İskelesi', slug: 'h-tipi-kalip-iskelesi', sku: 'DEMIRAY-H-TIPI-KALIP-ISKELESI', categorySlug: 'kalip-malzemeleri' },
  { name: 'Tayrot Demiri', slug: 'tayrot-demiri', sku: 'DEMIRAY-TAYROT-DEMIRI', categorySlug: 'kalip-malzemeleri' },
  { name: 'Kalıp Çirozu', slug: 'kalip-cirozu', sku: 'DEMIRAY-KALIP-CIROZU', categorySlug: 'kalip-malzemeleri' },
  { name: 'Çimento', slug: 'cimento', sku: 'DEMIRAY-CIMENTO', categorySlug: 'imalat-malzemeleri' },
  { name: 'Nervürlü İnşaat Demiri', slug: 'nervurlu-insaat-demiri', sku: 'DEMIRAY-NERVURLU-INSAAT-DEMIRI', categorySlug: 'imalat-malzemeleri' },
  { name: 'İnşaat Bağ Teli', slug: 'insaat-bag-teli', sku: 'DEMIRAY-INSAAT-BAG-TELI', categorySlug: 'imalat-malzemeleri' },
  { name: 'İnşaat Tuğlası', slug: 'insaat-tuglasi', sku: 'DEMIRAY-INSAAT-TUGLASI', categorySlug: 'imalat-malzemeleri' },
  { name: 'Gazbeton', slug: 'gazbeton', sku: 'DEMIRAY-GAZBETON', categorySlug: 'imalat-malzemeleri' },
  { name: 'Bims Blok', slug: 'bims-blok', sku: 'DEMIRAY-BIMS-BLOK', categorySlug: 'imalat-malzemeleri' },
  { name: 'Gazbeton Yapıştırıcısı', slug: 'gazbeton-yapistiricisi', sku: 'DEMIRAY-GAZBETON-YAPISTIRICISI', categorySlug: 'imalat-malzemeleri' },
  { name: '50 Kg Kireç', slug: '50-kg-kirec', sku: 'DEMIRAY-50-KG-KIREC', categorySlug: 'imalat-malzemeleri' },
  { name: 'İnşaat Çivisi', slug: 'insaat-civisi', sku: 'DEMIRAY-INSAAT-CIVISI', categorySlug: 'baglanti-elemanlari' },
  { name: 'Hasır Sehpası', slug: 'hasir-sehpasi', sku: 'DEMIRAY-HASIR-SEHPASI', categorySlug: 'imalat-malzemeleri' },
];

async function main() {
  const deactivated = await prisma.product.updateMany({
    where: { slug: { in: legacyDevSampleSlugs }, isActive: true },
    data: { isActive: false },
  });

  let created = 0;
  let skipped = 0;
  for (const definition of newQuoteOnlyProducts) {
    const existing = await prisma.product.findUnique({ where: { slug: definition.slug }, select: { id: true } });
    if (existing) {
      skipped += 1;
      continue;
    }
    const category = await prisma.category.findUnique({ where: { slug: definition.categorySlug }, select: { id: true } });
    if (!category) {
      console.warn(`Category not found for slug '${definition.categorySlug}', skipping '${definition.name}'.`);
      continue;
    }
    await prisma.product.create({
      data: {
        name: definition.name,
        slug: definition.slug,
        sku: definition.sku,
        regularPrice: 0.01,
        pricingMode: 'QUOTE_ONLY',
        stockQuantity: 0,
        lowStockThreshold: 5,
        isActive: true,
        categoryId: category.id,
      },
    });
    created += 1;
  }

  console.log(`Quote-only product import complete: ${created} created, ${skipped} already existed, ${deactivated.count} legacy development samples deactivated.`);
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
