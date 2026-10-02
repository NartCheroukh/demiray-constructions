'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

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
