import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { categorySkuPrefix, nextCategorySkus } from '../lib/sku';

type CategoryRow = { id: string; name: string; skuPrefix: string | null; skuCounter: number };
type PlannedSku = { kind: 'product' | 'variant'; id: string; name: string; categoryId: string; sku: string };

async function main() {
  const apply = process.argv.includes('--apply');
  const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'Category'
      AND column_name IN ('skuPrefix', 'skuCounter')
  `;
  const hasSkuColumns = columns.length === 2;
  const categories = await prisma.$queryRaw<CategoryRow[]>`
    SELECT
      "id",
      "name",
      ${hasSkuColumns ? Prisma.raw('"skuPrefix"') : Prisma.raw('NULL::text')} AS "skuPrefix",
      ${hasSkuColumns ? Prisma.raw('"skuCounter"') : Prisma.raw('0::integer')} AS "skuCounter"
    FROM "Category"
    ORDER BY "name", "id"
  `;
  const [products, variants] = await Promise.all([
    prisma.product.findMany({ select: { id: true, name: true, sku: true, categoryId: true } }),
    prisma.productVariant.findMany({ select: { id: true, name: true, sku: true, product: { select: { categoryId: true } } } }),
  ]);
  const prefixByCategory = new Map(categories.map((category) => [
    category.id,
    category.skuPrefix ?? categorySkuPrefix(category.name),
  ]));
  const prefixGroups = new Map<string, CategoryRow[]>();
  for (const category of categories) {
    const prefix = prefixByCategory.get(category.id);
    if (!prefix) continue;
    prefixGroups.set(prefix, [...(prefixGroups.get(prefix) ?? []), category]);
  }
  const prefixConflicts = [...prefixGroups].filter(([, matches]) => matches.length > 1);
  const skuOwners = new Map<string, string[]>();
  for (const product of products) {
    skuOwners.set(product.sku.toUpperCase(), [...(skuOwners.get(product.sku.toUpperCase()) ?? []), `Ürün: ${product.name} (${product.id})`]);
  }
  for (const variant of variants) {
    if (!variant.sku) continue;
    skuOwners.set(variant.sku.toUpperCase(), [...(skuOwners.get(variant.sku.toUpperCase()) ?? []), `Varyant: ${variant.name} (${variant.id})`]);
  }
  const skuConflicts = [...skuOwners].filter(([, owners]) => owners.length > 1);
  const usedByCategory = new Map<string, Set<string>>();
  for (const product of products) {
    if (product.categoryId) {
      usedByCategory.set(product.categoryId, new Set([...(usedByCategory.get(product.categoryId) ?? []), product.sku.toUpperCase()]));
    }
  }
  for (const variant of variants) {
    if (variant.product.categoryId && variant.sku) {
      usedByCategory.set(variant.product.categoryId, new Set([...(usedByCategory.get(variant.product.categoryId) ?? []), variant.sku.toUpperCase()]));
    }
  }
  const globallyUsedSkus = new Set(skuOwners.keys());

  const categoryRows = categories.map((category) => ({
    category: category.name,
    id: category.id,
    currentPrefix: category.skuPrefix ?? '(yok)',
    proposedPrefix: prefixByCategory.get(category.id) || '(atanamıyor)',
    products: products.filter((product) => product.categoryId === category.id).length,
    variants: variants.filter((variant) => variant.product.categoryId === category.id).length,
  }));
  console.log('\nKategori kısaltma önizlemesi:');
  console.table(categoryRows);
  console.log('\nÖnceden kodu olmayan SKU kayıtlarının önizlemesi:');

  const plans: PlannedSku[] = [];
  const ambiguousCategoryIds = new Set(prefixConflicts.flatMap(([, matches]) => matches.map((category) => category.id)));
  const orderedProducts = products.filter((product) => !product.sku.trim()).sort((a, b) => a.id.localeCompare(b.id));
  const orderedVariants = variants.filter((variant) => !variant.sku?.trim()).sort((a, b) => a.id.localeCompare(b.id));
  for (const category of categories) {
    const prefix = prefixByCategory.get(category.id);
    if (!prefix || ambiguousCategoryIds.has(category.id)) continue;
    const used = usedByCategory.get(category.id) ?? new Set<string>();
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
    const existingPrefixSkus = [...globallyUsedSkus].filter((sku) => sku.startsWith(`${prefix}-`.toUpperCase()));
    let sequence = Math.max(category.skuCounter, ...[...new Set([...used, ...existingPrefixSkus])].map((sku) => Number(pattern.exec(sku)?.[1] ?? 0)));
    const next = () => {
      do {
        sequence += 1;
      } while (used.has(`${prefix}-${String(sequence).padStart(3, '0')}`.toUpperCase()) || globallyUsedSkus.has(`${prefix}-${String(sequence).padStart(3, '0')}`.toUpperCase()));
      const sku = `${prefix}-${String(sequence).padStart(3, '0')}`;
      used.add(sku.toUpperCase());
      globallyUsedSkus.add(sku.toUpperCase());
      return sku;
    };
    for (const product of orderedProducts.filter((entry) => entry.categoryId === category.id)) {
      plans.push({ kind: 'product', id: product.id, name: product.name, categoryId: category.id, sku: next() });
    }
    for (const variant of orderedVariants.filter((entry) => entry.product.categoryId === category.id)) {
      plans.push({ kind: 'variant', id: variant.id, name: variant.name, categoryId: category.id, sku: next() });
    }
  }
  const missingRecords = [
    ...orderedProducts.map((record) => ({ kind: 'product' as const, id: record.id, name: record.name, categoryId: record.categoryId })),
    ...orderedVariants.map((record) => ({ kind: 'variant' as const, id: record.id, name: record.name, categoryId: record.product.categoryId })),
  ];
  const categoryNameById = new Map(categories.map((category) => [category.id, category.name]));
  const unplanned = missingRecords.filter((record) => !plans.some((plan) => plan.id === record.id)).map((record) => ({
    kind: record.kind,
    id: record.id,
    name: record.name,
    category: record.categoryId ? categoryNameById.get(record.categoryId) ?? record.categoryId : '(kategorisiz)',
    reason: !record.categoryId
      ? 'Kategori atanmalı'
      : ambiguousCategoryIds.has(record.categoryId)
        ? `${prefixByCategory.get(record.categoryId)} kısaltması çakışıyor`
        : 'Kategori kısaltması oluşturulamıyor',
  }));
  console.log(`\nEksik SKU sayısı: ${missingRecords.length} · önerilen: ${plans.length} · çözüm bekleyen: ${unplanned.length}`);
  console.table(plans.map(({ kind, id, name, sku }) => ({ kind, id, name, proposedSku: sku })));
  if (unplanned.length) {
    console.log('\nKısaltma/kategori çözümü bekleyen eksik SKU kayıtları:');
    console.table(unplanned);
  }

  console.log('\nOlası kategori kısaltması çakışmaları:');
  console.table(prefixConflicts.map(([prefix, matches]) => ({ prefix, categories: matches.map((category) => `${category.name} (${category.id})`).join(' | ') })));
  console.log('\nMevcut SKU çakışmaları (büyük/küçük harf duyarsız):');
  console.table(skuConflicts.map(([sku, owners]) => ({ sku, records: owners.join(' | ') })));

  if (!apply) {
    console.log('\nSalt okunur önizleme tamamlandı. Uygulamak için migration sonrasında --apply kullanın.');
    return;
  }
  if (!hasSkuColumns) throw new Error('Önce Prisma migration uygulanmalı; hiçbir kayıt değiştirilmedi.');
  if (prefixConflicts.length) throw new Error('Kategori kısaltması çakışmaları çözülmeden toplu güncelleme yapılmadı.');
  if (skuConflicts.length) console.log('Mevcut SKU çakışmaları değiştirilmeden korunacak; yeni kodlar bu mevcut değerlerden kaçınacak.');
  const missingAssignments = [
    ...orderedProducts.filter((product) => !product.categoryId || !prefixByCategory.get(product.categoryId)),
    ...orderedVariants.filter((variant) => !variant.product.categoryId || !prefixByCategory.get(variant.product.categoryId)),
  ];
  if (missingAssignments.length) throw new Error(`${missingAssignments.length} kaydın kategorisi/kısaltması eksik; hiçbir kayıt değiştirilmedi.`);

  await prisma.$transaction(async (transaction) => {
    for (const category of categories) {
      if (!category.skuPrefix) {
        const prefix = prefixByCategory.get(category.id);
        if (prefix) await transaction.category.update({ where: { id: category.id }, data: { skuPrefix: prefix } });
      }
    }
    for (const category of categories) {
      const categoryPlans = plans.filter((plan) => plan.categoryId === category.id);
      if (!categoryPlans.length) continue;
      const allocated = await nextCategorySkus(transaction, category.id, categoryPlans.length);
      if (allocated.some((sku, index) => sku !== categoryPlans[index].sku)) {
        throw new Error(`Önizleme güncelliğini yitirdi (${category.name}); hiçbir SKU güncellenmedi.`);
      }
      const productsToUpdate = categoryPlans.filter((plan) => plan.kind === 'product').map(({ id, sku }) => ({ id, sku }));
      const variantsToUpdate = categoryPlans.filter((plan) => plan.kind === 'variant').map(({ id, sku }) => ({ id, sku }));
      if (productsToUpdate.length) {
        const updated = await transaction.$executeRaw`
          UPDATE "Product" AS product
          SET "sku" = assignment."sku"
          FROM jsonb_to_recordset(${JSON.stringify(productsToUpdate)}::jsonb) AS assignment("id" TEXT, "sku" TEXT)
          WHERE product."id" = assignment."id"
        `;
        if (updated !== productsToUpdate.length) throw new Error(`Ürün SKU güncellemesi tamamlanmadı (${category.name}).`);
      }
      if (variantsToUpdate.length) {
        const updated = await transaction.$executeRaw`
          UPDATE "ProductVariant" AS variant
          SET "sku" = assignment."sku"
          FROM jsonb_to_recordset(${JSON.stringify(variantsToUpdate)}::jsonb) AS assignment("id" TEXT, "sku" TEXT)
          WHERE variant."id" = assignment."id"
        `;
        if (updated !== variantsToUpdate.length) throw new Error(`Varyant SKU güncellemesi tamamlanmadı (${category.name}).`);
      }
    }
  }, { maxWait: 10000, timeout: 60000 });
  console.log(`Güncelleme tamamlandı: ${plans.length} SKU, ${categories.filter((category) => !category.skuPrefix).length} kategori kısaltması.`);
}

main()
  .catch((error: unknown) => {
    console.error('SKU önizleme/güncelleme başarısız:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
