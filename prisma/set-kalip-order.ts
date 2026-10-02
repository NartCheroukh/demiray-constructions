import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const KALIP_SLUG = 'kalip-malzemeleri';

async function cloneProduct(sourceSlug: string, data: { slug: string; sku: string; name: string; shortDescription?: string | null; attributes?: Array<{ key: string; value: string }> }) {
  const existing = await prisma.product.findUnique({ where: { slug: data.slug } });
  if (existing) return existing;
  const source = await prisma.product.findUniqueOrThrow({ where: { slug: sourceSlug }, include: { images: true, attributes: true } });
  const created = await prisma.product.create({
    data: {
      name: data.name, slug: data.slug, sku: data.sku,
      shortDescription: data.shortDescription === undefined ? source.shortDescription : data.shortDescription,
      description: source.description, pricingMode: 'QUOTE_ONLY', regularPrice: 0.01, vatRate: source.vatRate, unit: source.unit,
      stockQuantity: 0, isActive: true, brandId: source.brandId, categoryId: source.categoryId,
    },
  });
  if (source.images.length) await prisma.productImage.createMany({ data: source.images.map((image) => ({ productId: created.id, url: image.url, storageKey: image.storageKey, altText: data.name, sortOrder: image.sortOrder, isPrimary: image.isPrimary, width: image.width, height: image.height })) });
  const attributes = data.attributes ?? source.attributes.map(({ key, value }) => ({ key, value }));
  if (attributes.length) await prisma.productAttribute.createMany({ data: attributes.map((attribute) => ({ ...attribute, productId: created.id })) });
  console.log('created', data.name);
  return created;
}

async function main() {
  const kaba = await prisma.category.findUniqueOrThrow({ where: { slug: 'kaba-insaat-malzemesi' } });
  const categoryOrder: Array<[string, string, number]> = [
    ['kalip-malzemeleri', 'Kalıp Malzemeleri', 1],
    ['imalat-malzemeleri', 'İmalat Malzemeleri', 2],
    ['duvar-cati-malzemeleri', 'Duvar & Çatı Malzemeleri', 3],
  ];
  for (const [slug, name, sortOrder] of categoryOrder) {
    await prisma.category.updateMany({ where: { slug, parentId: kaba.id }, data: { name, sortOrder } });
  }

  const kalip = await prisma.category.findUniqueOrThrow({ where: { slug: KALIP_SLUG } });
  const plywood18 = 'playwood-hus-agaci-kalip-kontrplaki';
  await prisma.product.update({ where: { slug: plywood18 }, data: { name: 'Playwood Huş Ağacı Kalıp Kontrplağı 18mm' } });
  await cloneProduct(plywood18, {
    slug: 'playwood-hus-agaci-kalip-kontrplagi-20mm', sku: 'DEM-PLK-20-125x250', name: 'Playwood Huş Ağacı Kalıp Kontrplağı 20mm',
    shortDescription: '20 mm kalınlığında, 125x250 cm ölçülerinde profesyonel kalıp kontrplağı.',
    attributes: [{ key: 'Kalınlık', value: '20 mm' }, { key: 'Ölçü', value: '125 × 250 cm' }, { key: 'Malzeme', value: 'Huş ağacı' }, { key: 'Kullanım', value: 'Kalıp / yapı uygulamaları' }],
  });

  // Mevcut geliştirme kayıtları yeniden kullanılır; yeni kayıt açılmaz.
  const keresteDescription = (await prisma.product.findUniqueOrThrow({ where: { slug: 'kereste' } })).description;
  for (const [slug, sku, name] of [['dev-kalip-malzemeleri-kereste-5x5', 'DEMIRAY-KERESTE-5X5', 'Kereste 5x5'], ['dev-kalip-malzemeleri-kereste-10x10', 'DEMIRAY-KERESTE-10X10', 'Kereste 10x10']]) {
    await prisma.product.update({ where: { slug }, data: { sku, name, description: keresteDescription, shortDescription: null, pricingMode: 'QUOTE_ONLY', regularPrice: 0.01, isActive: true } });
  }
  await prisma.product.update({ where: { slug: 'kereste' }, data: { isActive: false, sortOrder: 100 } });

  await cloneProduct('kereste', { slug: 'kalas', sku: 'DEMIRAY-KALAS', name: 'Kalas', shortDescription: null });

  await prisma.product.update({ where: { slug: 'teleskopik-direk' }, data: { name: 'Teleskopik Direk 3.5 Metre' } });
  await cloneProduct('teleskopik-direk', { slug: 'teleskopik-direk-4-metre', sku: 'DEMIRAY-TELESKOPIK-DIREK-4M', name: 'Teleskopik Direk 4 Metre' });

  const order = [plywood18, 'playwood-hus-agaci-kalip-kontrplagi-20mm', 'dev-kalip-malzemeleri-kereste-5x5', 'dev-kalip-malzemeleri-kereste-10x10', 'kalas', 'teleskopik-direk', 'teleskopik-direk-4-metre', 'h-tipi-kalip-iskelesi', 'tayrot-demiri', 'kalip-cirozu'];
  for (const [index, slug] of order.entries()) await prisma.product.update({ where: { slug }, data: { sortOrder: index + 1, categoryId: kalip.id } });
  // Sıralanmayan kalan kayıtlar listenin sonuna düşer.
  await prisma.product.updateMany({ where: { categoryId: kalip.id, slug: { notIn: order }, sortOrder: { lt: 100 } }, data: { sortOrder: 100 } });
}

main().finally(() => prisma.$disconnect());
