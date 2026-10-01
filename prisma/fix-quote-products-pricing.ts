import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEM_ACTOR_EMAIL = 'nart@demiray.local';
const DEVELOPMENT_STOCK = 50;

const descriptions: Record<string, string> = {
  'kereste': 'İnşaat ve yapı uygulamalarında farklı kullanım alanlarına uygun kereste ürünüdür.',
  'teleskopik-direk': 'Betonarme kalıp uygulamalarında döşeme ve kalıp sistemlerini desteklemek için kullanılan ayarlanabilir yapı elemanıdır.',
  'h-tipi-kalip-iskelesi': 'Kalıp ve betonarme uygulamalarında taşıyıcı destek amacıyla kullanılan iskele sistemidir.',
  'tayrot-demiri': 'Kalıp sistemlerinin sabitlenmesi ve karşılıklı kalıp yüzeylerinin bağlanması için kullanılan bağlantı elemanıdır.',
  'kalip-cirozu': 'Kalıp uygulamalarında bağlantı ve sabitleme amacıyla kullanılan metal yapı elemanıdır.',
  'cimento': 'Yapı ve beton uygulamalarında kullanılan temel bağlayıcı yapı malzemesidir.',
  'nervurlu-insaat-demiri': 'Betonarme yapılarda donatı elemanı olarak kullanılan nervürlü çelik üründür.',
  'insaat-bag-teli': 'Betonarme donatı ve çeşitli inşaat uygulamalarında bağlama amacıyla kullanılan tel ürünüdür.',
  'insaat-tuglasi': 'Duvar ve yapı uygulamalarında kullanılan yapı elemanıdır.',
  'gazbeton': 'Duvar ve yapı uygulamalarında kullanılan hafif yapı blok ürünüdür.',
  'bims-blok': 'Duvar ve yapı uygulamalarında kullanılan hafif blok yapı malzemesidir.',
  'gazbeton-yapistiricisi': 'Gazbeton blokların örülmesi ve birleştirilmesi için kullanılan yapı kimyasalıdır.',
  '50-kg-kirec': 'Yapı, sıva ve çeşitli inşaat uygulamalarında kullanılan kireç ürünüdür.',
  'insaat-civisi': 'Genel inşaat ve ahşap uygulamalarında kullanılan bağlantı elemanıdır.',
  'hasir-sehpasi': 'Betonarme uygulamalarında donatı hasırlarının uygun kotta tutulmasına yardımcı olan destek elemanıdır.',
};

async function main() {
  const actor = await prisma.user.findUniqueOrThrow({ where: { email: SYSTEM_ACTOR_EMAIL }, select: { id: true } });
  const products = await prisma.product.findMany({ where: { pricingMode: 'QUOTE_ONLY', slug: { in: Object.keys(descriptions) } } });

  let updated = 0;
  for (const product of products) {
    const stockDelta = DEVELOPMENT_STOCK - product.stockQuantity;
    await prisma.$transaction(async (transaction) => {
      await transaction.product.update({
        where: { id: product.id },
        data: {
          pricingMode: 'FIXED',
          regularPrice: 1,
          stockQuantity: DEVELOPMENT_STOCK,
          description: product.description ?? descriptions[product.slug],
        },
      });

      if (product.regularPrice !== 1) {
        const batchId = `PRICE-FIX-${Date.now()}-${randomBytes(2).toString('hex').toUpperCase()}`;
        await transaction.priceUpdateBatch.create({ data: { batchId, actorId: actor.id, field: 'regularPrice', operation: 'MANUAL', value: 0, rounding: 'NONE', filtersJson: JSON.stringify({ productId: product.id }), productCount: 1, reason: 'Teklif bazlı üründen sabit fiyata geçiş' } });
        await transaction.priceHistory.create({ data: { productId: product.id, actorId: actor.id, batchId, field: 'regularPrice', oldPrice: product.regularPrice, newPrice: 1, operation: 'MANUAL', reason: 'Teklif bazlı üründen sabit fiyata geçiş' } });
      }

      if (stockDelta !== 0) {
        await transaction.inventoryMovement.create({ data: { productId: product.id, type: 'MANUAL_ADJUSTMENT', quantity: stockDelta, reason: 'Geliştirme stoğu - sabit fiyata geçiş', source: 'script' } });
      }

      await transaction.auditLog.create({ data: { userId: actor.id, action: 'product_updated', entity: 'Product', entityId: product.id, metadata: JSON.stringify({ sku: product.sku, pricingMode: 'FIXED', regularPrice: 1 }) } });
    });
    updated += 1;
  }

  console.log(`Pricing fix complete: ${updated} product(s) switched to FIXED at ₺1,00.`);
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
