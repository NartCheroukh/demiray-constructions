import { Prisma } from '@prisma/client';

type SkuTransaction = Prisma.TransactionClient;

export function categorySkuPrefix(name: string) {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ıİ]/g, 'i')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  if (/^banyo wc(?: |$)/i.test(normalized)) return 'BW';

  return normalized
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 8);
}

export async function nextCategorySkus(transaction: SkuTransaction, categoryId: string, count: number) {
  if (!Number.isInteger(count) || count < 1) throw new Error('SKU adedi en az bir olmalıdır.');
  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Category" WHERE "id" = ${categoryId} FOR UPDATE
  `;
  const category = await transaction.category.findUnique({
    where: { id: categoryId },
    select: { skuPrefix: true, skuCounter: true },
  });
  if (!category?.skuPrefix) throw new Error('Bu kategori için SKU kısaltması tanımlanmalıdır.');

  const stem = `${category.skuPrefix}-`;
  const [products, variants] = await Promise.all([
    transaction.product.findMany({ where: { sku: { startsWith: stem, mode: 'insensitive' } }, select: { sku: true } }),
    transaction.productVariant.findMany({ where: { sku: { startsWith: stem, mode: 'insensitive' } }, select: { sku: true } }),
  ]);
  const used = new Set([...products.map(({ sku }) => sku), ...variants.flatMap(({ sku }) => sku ? [sku] : [])].map((sku) => sku.toUpperCase()));
  const escapedPrefix = category.skuPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sequencePattern = new RegExp(`^${escapedPrefix}-(\\d+)$`, 'i');
  const existingMaximum = [...used].reduce((maximum, sku) => {
    const match = sequencePattern.exec(sku);
    return match ? Math.max(maximum, Number(match[1])) : maximum;
  }, 0);

  let sequence = Math.max(category.skuCounter, existingMaximum) + 1;
  const skus: string[] = [];
  while (skus.length < count) {
    const sku = `${stem}${String(sequence).padStart(3, '0')}`;
    if (!used.has(sku.toUpperCase())) {
      skus.push(sku);
      used.add(sku.toUpperCase());
    }
    sequence += 1;
  }
  await transaction.category.update({ where: { id: categoryId }, data: { skuCounter: sequence - 1 } });
  return skus;
}

export async function nextCategorySku(transaction: SkuTransaction, categoryId: string) {
  return (await nextCategorySkus(transaction, categoryId, 1))[0];
}
