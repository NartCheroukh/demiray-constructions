import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { importSku, normalizeSku, readCatalogWorkbook } from '../lib/catalog-workbook';

const workbookPath = 'C:\\Users\\nartc\\Desktop\\asdasdasdasdasdasdasdasd.xlsx';
const apply = process.argv.includes('--apply');
const CHUNK_SIZE = 25;

function databaseTarget(url: string) {
  try {
    const parsed = new URL(url);
    return { host: parsed.hostname, database: parsed.pathname.replace(/^\//, '') };
  } catch {
    return { host: 'unknown', database: 'unknown' };
  }
}

async function main() {
  const runtimeUrl = process.env.DATABASE_URL ?? '';
  const target = databaseTarget(runtimeUrl);
  if (!runtimeUrl ||
    target.database.toLocaleLowerCase() === 'neondb' ||
    (!target.database.toLocaleLowerCase().includes('_test') && !runtimeUrl.includes('127.0.0.1') && !runtimeUrl.includes('localhost'))) {
    throw new Error('Güvenli uygulama hedefi doğrulanamadı: DATABASE_URL test veya loopback veritabanına işaret etmiyor. Üretim verisi kopyasına yazma engellendi.');
  }
  if (!fs.existsSync(workbookPath)) throw new Error(`Excel dosyası bulunamadı: ${workbookPath}`);

  const file = fs.readFileSync(workbookPath);
  if (file.length > 4 * 1024 * 1024) throw new Error('Excel dosyası 4 MB sınırını aşıyor.');
  const rows = await readCatalogWorkbook(file, [], 'xlsx');
  const products = await prisma.product.findMany({
    take: 50001,
    select: {
      id: true,
      sku: true,
      name: true,
      eurSalePrice: true,
      currencyCode: true,
      pricingMode: true,
      regularPrice: true,
      salePrice: true,
      variants: {
        select: {
          id: true,
          sku: true,
          name: true,
          eurSalePrice: true,
          price: true,
          salePrice: true,
        },
      },
    },
  });
  if (products.length > 50000) throw new Error('Ürün sayısı güvenli sınırı aşıyor.');

  const targetBySku = new Map<string, { productId: string; variantId: string | null }>();
  const duplicateSkus = new Set<string>();
  for (const product of products) {
    const productKey = normalizeSku(product.sku);
    if (productKey) {
      if (targetBySku.has(productKey)) duplicateSkus.add(productKey);
      else targetBySku.set(productKey, { productId: product.id, variantId: null });
    }
    for (const variant of product.variants) {
      if (!variant.sku) continue;
      const variantKey = normalizeSku(variant.sku);
      if (!variantKey) continue;
      if (targetBySku.has(variantKey)) duplicateSkus.add(variantKey);
      else targetBySku.set(variantKey, { productId: product.id, variantId: variant.id });
    }
  }

  const actor = await prisma.user.findFirst({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (apply && !actor) throw new Error('Fiyat değişikliği için aktif bir SUPER_ADMIN veya ADMIN kullanıcısı bulunamadı.');

  const matched: Array<{
    rowId: number;
    sku: string;
    name: string;
    productId: string;
    variantId: string | null;
    price: Prisma.Decimal;
  }> = [];
  const unmatched: Array<{ rowId: number; sku: string; name: string }> = [];
  const missingPrice: Array<{ rowId: number; sku: string; name: string }> = [];
  for (const row of rows) {
    const sku = importSku(row.sku);
    const key = normalizeSku(sku);
    if (!key || duplicateSkus.has(key)) continue;
    const target = targetBySku.get(key);
    if (!target) {
      unmatched.push({ rowId: row.excelRow ?? row.row, sku, name: row.name });
      continue;
    }
    if (!row.price) {
      missingPrice.push({ rowId: row.excelRow ?? row.row, sku, name: row.name });
      continue;
    }
    matched.push({
      rowId: row.excelRow ?? row.row,
      sku,
      name: row.name,
      productId: target.productId,
      variantId: target.variantId,
      price: new Prisma.Decimal(row.price),
    });
  }

  let changed = 0;
  if (apply) {
    const batchId = `EUR-${randomUUID()}`;
    await prisma.priceUpdateBatch.create({
      data: {
        batchId,
        actorId: actor!.id,
        field: 'eurSalePrice',
        operation: 'MANUAL',
        value: 0,
        rounding: 'NONE',
        filtersJson: JSON.stringify({ source: 'EXCEL_TOPLAM', workbook: workbookPath, apply: true }),
        productCount: 0,
        reason: 'Excel TOPLAM sütunundan EUR satış fiyatları',
      },
    });
    const uniqueMatched = [...new Map(matched.map((item) => [`${item.productId}:${item.variantId ?? ''}`, item])).values()];
    const productById = new Map(products.map((product) => [product.id, product]));

    for (let start = 0; start < uniqueMatched.length; start += CHUNK_SIZE) {
      const chunk = uniqueMatched.slice(start, start + CHUNK_SIZE);
      changed += await prisma.$transaction(async (tx) => {
        let chunkChanged = 0;
        for (const item of chunk) {
          const product = productById.get(item.productId);
          if (!product) continue;

          if (item.variantId) {
            const variant = product.variants.find((candidate) => candidate.id === item.variantId);
            if (!variant) continue;
            if (variant.eurSalePrice?.equals(item.price)) continue;
            const updated = await tx.productVariant.updateMany({
              where: { id: variant.id, productId: product.id, eurSalePrice: variant.eurSalePrice },
              data: { eurSalePrice: item.price },
            });
            if (updated.count !== 1) throw new Error(`Varyant fiyatı eşzamanlı olarak değiştirildi: ${item.name}`);
            await tx.product.updateMany({
              where: { id: product.id, pricingMode: { not: 'FIXED' } },
              data: { currencyCode: 'EUR', pricingMode: 'FIXED' },
            });
            await tx.priceHistory.create({
              data: {
                productId: product.id,
                variantId: variant.id,
                actorId: actor!.id,
                batchId,
                field: 'eurSalePrice',
                operation: 'MANUAL',
                importId: null,
                source: 'EXCEL',
                oldEurPrice: variant.eurSalePrice,
                newEurPrice: item.price,
                oldEffectiveEurPrice: variant.eurSalePrice,
                oldPrice: variant.salePrice ?? variant.price,
                oldCurrency: variant.eurSalePrice ? 'EUR' : product.currencyCode,
                newCurrency: 'EUR',
                reason: `Excel TOPLAM sütunu · satır ${item.rowId} · ${item.sku}`,
              },
            });
          } else {
            if (product.eurSalePrice?.equals(item.price) &&
              product.currencyCode === 'EUR' &&
              product.pricingMode === 'FIXED') continue;
            const updated = await tx.product.updateMany({
              where: {
                id: product.id,
                eurSalePrice: product.eurSalePrice,
                currencyCode: product.currencyCode,
                pricingMode: product.pricingMode,
              },
              data: {
                eurSalePrice: item.price,
                currencyCode: 'EUR',
                pricingMode: 'FIXED',
              },
            });
            if (updated.count !== 1) throw new Error(`Ürün fiyatı eşzamanlı olarak değiştirildi: ${item.name}`);
            await tx.priceHistory.create({
              data: {
                productId: product.id,
                variantId: null,
                actorId: actor!.id,
                batchId,
                field: 'eurSalePrice',
                operation: 'MANUAL',
                importId: null,
                source: 'EXCEL',
                oldEurPrice: product.eurSalePrice,
                newEurPrice: item.price,
                oldEffectiveEurPrice: product.eurSalePrice,
                oldPrice: product.salePrice ?? product.regularPrice,
                oldCurrency: product.eurSalePrice ? 'EUR' : product.currencyCode,
                newCurrency: 'EUR',
                reason: `Excel TOPLAM sütunu · satır ${item.rowId} · ${item.sku}`,
              },
            });
          }
          chunkChanged += 1;
        }
        return chunkChanged;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 300000 });
    }

    await prisma.priceUpdateBatch.update({
      where: { batchId },
      data: { productCount: changed },
    });
  }

  console.log(JSON.stringify({
    target,
    mode: apply ? 'apply' : 'dry-run',
    workbookRows: rows.length,
    matchedRows: matched.length,
    unmatchedRows: unmatched.length,
    missingPriceRows: missingPrice.length,
    changed,
    unmatched: unmatched.slice(0, 30),
    missingPrice: missingPrice.slice(0, 30),
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'EUR fiyat aktarımı tamamlanamadı.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
