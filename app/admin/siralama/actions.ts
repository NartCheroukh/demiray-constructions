'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { nextSortOrder, normalizeCategoryOrder } from '@/lib/catalog-order';

const idsSchema = z.object({ parentId: z.string().min(1), ids: z.array(z.string().min(1)).min(1).max(1000) });

function assertSameSet(expected: string[], received: string[]) {
  if (new Set(received).size !== received.length || received.length !== expected.length || !received.every((id) => expected.includes(id))) {
    throw new Error('Liste güncel değil. Sayfayı yenileyip tekrar deneyin.');
  }
}

export async function saveSubcategoryOrder(input: unknown) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const { parentId, ids } = idsSchema.parse(input);
  const current = await prisma.category.findMany({ where: { parentId }, select: { id: true } });
  assertSameSet(current.map((category) => category.id), ids);
  await prisma.$transaction([
    ...ids.map((id, index) => prisma.category.update({ where: { id }, data: { sortOrder: index + 1 } })),
    prisma.auditLog.create({ data: { userId: actor.id, action: 'subcategory_reordered', entity: 'Category', entityId: parentId, metadata: JSON.stringify({ order: ids }) } }),
  ]);
  revalidatePath('/', 'layout');
  return { success: true };
}

export async function saveProductOrder(input: unknown) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const { parentId: categoryId, ids } = idsSchema.parse(input);
  const current = await prisma.product.findMany({ where: { categoryId }, select: { id: true } });
  assertSameSet(current.map((product) => product.id), ids);
  await prisma.$transaction([
    ...ids.map((id, index) => prisma.product.update({ where: { id }, data: { sortOrder: index + 1 } })),
    prisma.auditLog.create({ data: { userId: actor.id, action: 'products_reordered', entity: 'Category', entityId: categoryId, metadata: JSON.stringify({ order: ids }) } }),
  ]);
  revalidatePath('/', 'layout');
  return { success: true };
}

const moveSchema = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(200),
  mainCategoryId: z.string().min(1),
  subcategoryId: z.string().min(1),
});

class MoveError extends Error {}

export async function moveProductsToCategory(input: unknown): Promise<{ ok: true; moved: number } | { ok: false; error: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success || new Set(parsed.data.productIds).size !== parsed.data.productIds.length) return { ok: false, error: 'Ürün taşınamadı.' };
  const { productIds, mainCategoryId, subcategoryId } = parsed.data;
  try {
    const moved = await prisma.$transaction(async (transaction) => {
      const [main, sub] = await Promise.all([
        transaction.category.findUnique({ where: { id: mainCategoryId }, select: { id: true, parentId: true } }),
        transaction.category.findUnique({ where: { id: subcategoryId }, select: { id: true, parentId: true } }),
      ]);
      if (!main || main.parentId || !sub || sub.parentId !== main.id) throw new MoveError('Seçilen alt kategori ana kategoriye ait değil.');
      const products = await transaction.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, categoryId: true, sortOrder: true } });
      if (products.length !== productIds.length) throw new MoveError('Ürün bulunamadı.');
      const byId = new Map(products.map((product) => [product.id, product]));
      // Seçim sırası (arayüzdeki sıra) hedef kategoride korunur.
      const toMove = productIds.map((id) => byId.get(id)!).filter((product) => product.categoryId !== sub.id);
      if (!toMove.length) throw new MoveError('Seçilen ürünler zaten bu kategoride.');
      let position = await nextSortOrder(transaction, sub.id);
      const sources = new Set<string>();
      for (const product of toMove) {
        await transaction.product.update({ where: { id: product.id }, data: { categoryId: sub.id, sortOrder: position } });
        await transaction.auditLog.create({
          data: {
            userId: actor.id,
            action: 'PRODUCT_CATEGORY_CHANGED',
            entity: 'Product',
            entityId: product.id,
            metadata: JSON.stringify({ productId: product.id, productName: product.name, oldCategoryId: product.categoryId, newCategoryId: sub.id, oldSortOrder: product.sortOrder, newSortOrder: position, source: 'ordering_page', batchSize: toMove.length }),
          },
        });
        if (product.categoryId) sources.add(product.categoryId);
        position += 1;
      }
      for (const sourceId of sources) await normalizeCategoryOrder(transaction, sourceId);
      return toMove.length;
    }, { maxWait: 10000, timeout: 20000 });
    revalidatePath('/', 'layout');
    return { ok: true, moved };
  } catch (error) {
    if (error instanceof MoveError) return { ok: false, error: error.message };
    console.error('Product category move failed:', error);
    return { ok: false, error: 'Ürün taşınamadı.' };
  }
}

