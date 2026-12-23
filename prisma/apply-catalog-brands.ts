import fs from 'node:fs';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ensureCatalogBrandNames, getWorkbookBrandNames, splitCatalogBrandNames } from '../lib/catalog-brands';
import { importSku, normalizeSku, readCatalogWorkbook } from '../lib/catalog-workbook';

const workbookPath = 'C:\\Users\\nartc\\Desktop\\asdasdasdasdasdasdasdasd.xlsx';
const apply = process.argv.includes('--apply');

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
      brandId: true,
      brand: { select: { id: true, name: true } },
      variants: { select: { id: true, sku: true } },
    },
  });
  if (products.length > 50000) throw new Error('Ürün sayısı güvenli sınırı aşıyor.');

  const productBySku = new Map<string, typeof products[number]>();
  const duplicateSkus = new Set<string>();
  for (const product of products) {
    const key = normalizeSku(product.sku);
    if (key) {
      if (productBySku.has(key)) duplicateSkus.add(key);
      else productBySku.set(key, product);
    }
    for (const variant of product.variants) {
      if (!variant.sku) continue;
      const variantKey = normalizeSku(variant.sku);
      if (variantKey) {
        if (productBySku.has(variantKey)) duplicateSkus.add(variantKey);
        else productBySku.set(variantKey, product);
      }
    }
  }

  const actor = await prisma.user.findFirst({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (apply && !actor) throw new Error('Marka değişikliği için aktif bir SUPER_ADMIN veya ADMIN kullanıcısı bulunamadı.');

  const matched: Array<{ rowId: number; sku: string; productId: string; productName: string; brandNames: string[]; brandOld: string }> = [];
  const unmatched: Array<{ rowId: number; sku: string; name: string }> = [];
  for (const row of rows) {
    const sku = importSku(row.sku);
    const key = normalizeSku(sku);
    if (!key || duplicateSkus.has(key)) continue;
    const product = productBySku.get(key);
    if (!product) {
      unmatched.push({ rowId: row.excelRow ?? row.row, sku, name: row.name });
      continue;
    }
    const sourceBrand = getWorkbookBrandNames(row.source);
    const brandNames = splitCatalogBrandNames(sourceBrand);
    if (!brandNames.length) continue;
    matched.push({
      rowId: row.excelRow ?? row.row,
      sku,
      productId: product.id,
      productName: product.name,
      brandNames,
      brandOld: product.brand?.name ?? '',
    });
  }

  let changed = 0;
  if (apply) {
    const uniqueMatched = [...new Map(matched.map((item) => [item.productId, item])).values()];
    const allNames = [...new Set(uniqueMatched.flatMap((item) => item.brandNames))];
    changed = await prisma.$transaction(async (tx) => {
      const brands = await ensureCatalogBrandNames(tx, allNames);
      let updated = 0;
      const auditRows: Array<{ userId: string; action: string; entity: string; entityId: string; metadata: string }> = [];
      for (const item of uniqueMatched) {
        const primaryName = item.brandNames[0];
        const brand = brands.get(primaryName.toLocaleUpperCase('tr-TR'));
        if (!brand) continue;
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          select: { id: true, brandId: true },
        });
        if (!product || product.brandId === brand.id) continue;
        const update = await tx.product.updateMany({
          where: { id: product.id, brandId: product.brandId },
          data: { brandId: brand.id },
        });
        if (update.count !== 1) throw new Error(`Ürün eşzamanlı olarak değiştirildi: ${item.productName}`);
        updated += 1;
        auditRows.push({
          userId: actor!.id,
          action: 'catalog_brand_bulk_applied',
          entity: 'Product',
          entityId: product.id,
          metadata: JSON.stringify({
            source: 'asdasdasdasdasdasdasdasd.xlsx',
            excelRow: item.rowId,
            sku: item.sku,
            oldBrand: item.brandOld,
            brandId: brand.id,
            brandNames: item.brandNames,
          }),
        });
      }
      if (auditRows.length) await tx.auditLog.createMany({ data: auditRows });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 300000 });
  }

  console.log(JSON.stringify({
    target,
    mode: apply ? 'apply' : 'dry-run',
    workbookRows: rows.length,
    matchedRows: matched.length,
    unmatchedRows: unmatched.length,
    changed,
    unmatched: unmatched.slice(0, 30),
  }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Marka aktarımı tamamlanamadı.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
