'use server';

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

const configSchema = z.object({
  operation: z.enum(['PERCENT_INCREASE', 'PERCENT_DECREASE', 'FIXED_INCREASE', 'FIXED_DECREASE']),
  value: z.number().positive().max(100000000),
  field: z.enum(['regularPrice', 'salePrice', 'costPrice']),
  scope: z.enum(['all', 'mainCategory', 'subcategory', 'brand', 'selected']),
  categoryId: z.string().optional(),
  brandId: z.string().optional(),
  productIds: z.array(z.string()).max(1000),
  activeOnly: z.boolean(),
  inStockOnly: z.boolean(),
  rounding: z.enum(['NONE', 'NEAREST_1', 'NEAREST_5', 'NEAREST_10', 'ENDING_90', 'ENDING_99']),
  reason: z.string().trim().max(500).optional(),
});
const previewItemSchema = z.object({ id: z.string(), oldPrice: z.number(), newPrice: z.number() });
type PriceConfig = z.infer<typeof configSchema>;
type PriceItem = { id: string; name: string; sku: string; oldPrice: number; newPrice: number };
const previewTokenSchema = z.object({ batchId: z.string(), actorId: z.string(), expiresAt: z.number(), fingerprint: z.string() });

function parseConfig(input: unknown): PriceConfig {
  const config = configSchema.parse(input);
  if (config.operation === 'PERCENT_DECREASE' && config.value >= 100) throw new Error('Yüzde düşüşü %100 değerinden küçük olmalıdır.');
  if (config.scope === 'mainCategory' || config.scope === 'subcategory') {
    if (!config.categoryId) throw new Error('Kategori seçin.');
  }
  if (config.scope === 'brand' && !config.brandId) throw new Error('Marka seçin.');
  if (config.scope === 'selected' && config.productIds.length === 0) throw new Error('En az bir ürün seçin.');
  return config;
}

async function findProducts(config: PriceConfig, client: typeof prisma | Prisma.TransactionClient = prisma) {
  const where: Record<string, unknown> = {
    ...(config.activeOnly ? { isActive: true } : {}),
    ...(config.inStockOnly ? { stockQuantity: { gt: 0 } } : {}),
    ...(config.scope === 'brand' ? { brandId: config.brandId } : {}),
    ...(config.scope === 'selected' ? { id: { in: config.productIds } } : {}),
  };
  if (config.scope === 'mainCategory' || config.scope === 'subcategory') {
    const category = await client.category.findUnique({ where: { id: config.categoryId }, select: { id: true, parentId: true, children: { select: { id: true } } } });
    if (!category) throw new Error('Kategori bulunamadı.');
    if (config.scope === 'mainCategory' && category.parentId) throw new Error('Ana kategori seçimi geçersiz.');
    if (config.scope === 'subcategory' && !category.parentId) throw new Error('Alt kategori seçimi geçersiz.');
    where.categoryId = config.scope === 'mainCategory' ? { in: [category.id, ...category.children.map((child) => child.id)] } : category.id;
  }
  const products = await client.product.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 1001, select: { id: true, name: true, sku: true, regularPrice: true, salePrice: true, costPrice: true } });
  if (products.length > 1000) throw new Error('Tek seferde en fazla 1.000 ürün güncellenebilir. Daraltılmış bir kapsam seçin.');
  return products;
}

function roundPrice(value: number, rounding: PriceConfig['rounding']) {
  let result = value;
  if (rounding === 'NEAREST_1') result = Math.round(value);
  if (rounding === 'NEAREST_5') result = Math.round(value / 5) * 5;
  if (rounding === 'NEAREST_10') result = Math.round(value / 10) * 10;
  if (rounding === 'ENDING_90') result = Math.floor(value) + 0.9;
  if (rounding === 'ENDING_99') result = Math.floor(value) + 0.99;
  return Math.round((result + Number.EPSILON) * 100) / 100;
}

function getUpdatedPrice(oldPrice: number | null, config: PriceConfig) {
  if (oldPrice === null) return null;
  let next = oldPrice;
  if (config.operation === 'PERCENT_INCREASE') next = oldPrice * (1 + config.value / 100);
  if (config.operation === 'PERCENT_DECREASE') next = oldPrice * (1 - config.value / 100);
  if (config.operation === 'FIXED_INCREASE') next = oldPrice + config.value;
  if (config.operation === 'FIXED_DECREASE') next = oldPrice - config.value;
  next = roundPrice(next, config.rounding);
  if (!Number.isFinite(next) || next <= 0) throw new Error('İşlem sıfır veya negatif fiyat oluşturuyor. Daha düşük bir indirim veya farklı yuvarlama seçin.');
  return next;
}

function makePreview(products: Awaited<ReturnType<typeof findProducts>>, config: PriceConfig): PriceItem[] {
  const items: PriceItem[] = [];
  for (const product of products) {
    const oldPrice = product[config.field];
    if (oldPrice === null) continue;
    const newPrice = getUpdatedPrice(oldPrice, config);
    if (newPrice === null) continue;
    if (config.field === 'regularPrice' && product.salePrice !== null && newPrice < product.salePrice) throw new Error(`${product.name}: yeni normal fiyat indirimli fiyatın altında kalıyor.`);
    if (config.field === 'salePrice' && newPrice > product.regularPrice) throw new Error(`${product.name}: yeni indirimli fiyat normal fiyatı aşamaz.`);
    if (newPrice === oldPrice) continue;
    items.push({ id: product.id, name: product.name, sku: product.sku, oldPrice, newPrice });
  }
  return items;
}

function priceFingerprint(config: PriceConfig, items: Array<{ id: string; oldPrice: number; newPrice: number }>) {
  const snapshot = items.map(({ id, oldPrice, newPrice }) => ({ id, oldPrice, newPrice }));
  return createHash('sha256').update(JSON.stringify({ config, snapshot })).digest('hex');
}

function makePreviewToken(actorId: string, config: PriceConfig, items: PriceItem[]) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET yapılandırılmalıdır.');
  const batchId = `PRICE-BATCH-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${randomBytes(2).toString('hex').toUpperCase()}`;
  const payload = Buffer.from(JSON.stringify({ batchId, actorId, expiresAt: Date.now() + 15 * 60 * 1000, fingerprint: priceFingerprint(config, items) })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return { batchId, previewToken: `${payload}.${signature}` };
}

function verifyPreviewToken(token: string, actorId: string, config: PriceConfig, items: Array<{ id: string; oldPrice: number; newPrice: number }>) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET yapılandırılmalıdır.');
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) throw new Error('Yeni bir fiyat önizlemesi oluşturun.');
  const expected = createHmac('sha256', secret).update(payload).digest();
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new Error('Fiyat önizlemesi geçersiz. Yeniden oluşturun.');
  let decoded: unknown;
  try { decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { throw new Error('Fiyat önizlemesi geçersiz. Yeniden oluşturun.'); }
  const parsed = previewTokenSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.actorId !== actorId || parsed.data.expiresAt <= Date.now() || parsed.data.fingerprint !== priceFingerprint(config, items)) {
    throw new Error('Fiyat önizlemesi geçersiz veya süresi dolmuş. Yeniden oluşturun.');
  }
  return parsed.data.batchId;
}

export async function previewBulkPriceChange(input: unknown) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  try {
    const config = parseConfig(input);
    if (config.field === 'costPrice' && actor.role !== 'SUPER_ADMIN') throw new Error('Alış fiyatı güncellemesi yalnızca SUPER_ADMIN rolüyle kullanılabilir.');
    const items = makePreview(await findProducts(config), config);
    if (!items.length) return { error: 'Bu kapsamda güncellenebilir fiyat bulunamadı.' };
    return { items, ...makePreviewToken(actor.id, config, items) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Önizleme oluşturulamadı.' };
  }
}

export async function applyBulkPriceChange(input: unknown, snapshotInput: unknown, previewToken: string) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const config = parseConfig(input);
  if (config.field === 'costPrice' && actor.role !== 'SUPER_ADMIN') throw new Error('Alış fiyatı güncellemesi yalnızca SUPER_ADMIN rolüyle kullanılabilir.');
  const snapshot = z.array(previewItemSchema).min(1).max(1000).parse(snapshotInput);
  const batchId = verifyPreviewToken(previewToken, actor.id, config, snapshot);
  let productCount = 0;
  await prisma.$transaction(async (transaction) => {
    const current = makePreview(await findProducts(config, transaction), config);
    if (snapshot.length !== current.length || snapshot.some((item, index) => item.id !== current[index]?.id || item.oldPrice !== current[index]?.oldPrice || item.newPrice !== current[index]?.newPrice)) {
      throw new Error('Ürün fiyatları önizlemeden sonra değişti. Yeni bir önizleme oluşturun.');
    }
    productCount = current.length;
    await transaction.priceUpdateBatch.create({ data: { batchId, actorId: actor.id, field: config.field, operation: config.operation, value: config.value, rounding: config.rounding, filtersJson: JSON.stringify({ scope: config.scope, categoryId: config.categoryId, brandId: config.brandId, productIds: config.productIds, activeOnly: config.activeOnly, inStockOnly: config.inStockOnly }), productCount: current.length, reason: config.reason } });
    for (const item of current) {
      const updated = await transaction.product.updateMany({ where: { id: item.id, [config.field]: item.oldPrice }, data: { [config.field]: item.newPrice } });
      if (updated.count !== 1) throw new Error('Bir ürün fiyatı önizlemeden sonra değişti. Yeni bir önizleme oluşturun.');
      await transaction.priceHistory.create({ data: { productId: item.id, actorId: actor.id, batchId, field: config.field, oldPrice: item.oldPrice, newPrice: item.newPrice, operation: config.operation, reason: config.reason } });
    }
    await transaction.auditLog.create({ data: { userId: actor.id, action: 'bulk_price_updated', entity: 'PriceUpdateBatch', entityId: batchId, metadata: JSON.stringify({ batchId, field: config.field, operation: config.operation, value: config.value, productCount: current.length, scope: config.scope, reason: config.reason }) } });
  }, { maxWait: 10000, timeout: 20000 });
  revalidatePath('/urunler');
  revalidatePath('/admin/urunler');
  revalidatePath('/admin/fiyatlar');
  revalidatePath('/admin/fiyatlar/gecmis');
  return { success: true, batchId, count: productCount };
}

export async function previewPriceBatchRollback(batchId: string) {
  await requireAdmin(['SUPER_ADMIN']);
  const batch = await prisma.priceUpdateBatch.findUnique({
    where: { batchId },
    include: { history: { include: { product: { select: { id: true, name: true, sku: true, regularPrice: true, salePrice: true, costPrice: true } } } } },
  });
  if (!batch || batch.isRolledBack || batch.operation === 'ROLLBACK' || batch.operation === 'MANUAL') return { error: 'Bu işlem grubu geri alınamaz veya daha önce geri alınmış.' };
  const conflicts = batch.history.filter((entry) => entry.product[batch.field as 'regularPrice' | 'salePrice' | 'costPrice'] !== entry.newPrice).map((entry) => entry.product.name);
  return { batchId, conflicts, items: batch.history.map((entry) => ({ id: entry.productId, name: entry.product.name, sku: entry.product.sku, currentPrice: entry.product[batch.field as 'regularPrice' | 'salePrice' | 'costPrice'], restorePrice: entry.oldPrice })) };
}

export async function rollbackPriceBatch(batchId: string) {
  const actor = await requireAdmin(['SUPER_ADMIN']);
  const rollbackBatchId = `${batchId}-ROLLBACK-${randomBytes(2).toString('hex').toUpperCase()}`;
  await prisma.$transaction(async (transaction) => {
    const batch = await transaction.priceUpdateBatch.findUnique({ where: { batchId }, include: { history: { include: { product: { select: { regularPrice: true, salePrice: true, costPrice: true } } } } } });
    if (!batch || batch.isRolledBack || batch.operation === 'ROLLBACK' || batch.operation === 'MANUAL') throw new Error('Bu işlem grubu geri alınamaz veya daha önce geri alınmış.');
    for (const entry of batch.history) {
      const currentPrice = entry.product[batch.field as 'regularPrice' | 'salePrice' | 'costPrice'];
      if (currentPrice !== entry.newPrice || entry.oldPrice === null || entry.newPrice === null) throw new Error('Bazı fiyatlar işlemden sonra değişti veya özgün değer bulunamadı. Geri alma iptal edildi.');
    }
    await transaction.priceUpdateBatch.create({ data: { batchId: rollbackBatchId, actorId: actor.id, field: batch.field, operation: 'ROLLBACK', value: 0, rounding: 'NONE', filtersJson: JSON.stringify({ originalBatchId: batchId }), productCount: batch.history.length, reason: `Geri alındı: ${batch.reason ?? batchId}` } });
    for (const entry of batch.history) {
      const updated = await transaction.product.updateMany({ where: { id: entry.productId, [entry.field]: entry.newPrice! }, data: { [entry.field]: entry.oldPrice } });
      if (updated.count !== 1) throw new Error('Bir ürün fiyatı geri alma sırasında değişti. İşlem iptal edildi.');
      await transaction.priceHistory.create({ data: { productId: entry.productId, actorId: actor.id, batchId: rollbackBatchId, field: entry.field, oldPrice: entry.newPrice, newPrice: entry.oldPrice, operation: 'ROLLBACK', reason: batchId } });
    }
    await transaction.priceUpdateBatch.update({ where: { id: batch.id }, data: { isRolledBack: true } });
    await transaction.auditLog.create({ data: { userId: actor.id, action: 'bulk_price_rolled_back', entity: 'PriceUpdateBatch', entityId: rollbackBatchId, metadata: JSON.stringify({ batchId, rollbackBatchId, productCount: batch.history.length }) } });
  }, { maxWait: 10000, timeout: 20000 });
  revalidatePath('/urunler');
  revalidatePath('/admin/fiyatlar/gecmis');
  return { success: true, batchId: rollbackBatchId };
}
