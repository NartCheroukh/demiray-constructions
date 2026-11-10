'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin-access';
import { slugify } from '@/lib/utils';
import { categorySkuPrefix } from '@/lib/sku';

const categoryFormSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(140).optional(),
  skuPrefix: z.string().trim().regex(/^[A-Z0-9]{1,8}$/),
  parentId: z.string().optional(),
  description: z.string().trim().max(2000).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000),
  isActive: z.boolean(),
  showInNavigation: z.boolean(),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
});

function optionalValue(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? '').trim();
  return value || undefined;
}

async function validateParentChange(categoryId: string | undefined, parentId: string | undefined) {
  if (!categoryId || !parentId) return;
  if (categoryId === parentId) throw new Error('Kategori kendisinin üst kategorisi olamaz.');

  const categories = await prisma.category.findMany({ select: { id: true, parentId: true } });
  const descendants = new Set<string>();
  let frontier = [categoryId];
  while (frontier.length) {
    const next = categories.filter((category) => category.parentId && frontier.includes(category.parentId)).map((category) => category.id);
    next.forEach((id) => descendants.add(id));
    frontier = next;
  }
  if (descendants.has(parentId)) throw new Error('Bir kategori kendi alt kategorisinin altına taşınamaz.');
}

export async function saveCategory(formData: FormData) {
  const admin = await requireAdmin();
  const id = optionalValue(formData, 'id');
  const parentId = optionalValue(formData, 'parentId');
  const name = String(formData.get('name') ?? '').trim();
  const slug = slugify(optionalValue(formData, 'slug') ?? name);
  const skuPrefix = (optionalValue(formData, 'skuPrefix') ?? categorySkuPrefix(name)).toUpperCase();
  const result = categoryFormSchema.safeParse({
    name,
    slug,
    skuPrefix,
    parentId,
    description: optionalValue(formData, 'description'),
    sortOrder: formData.get('sortOrder') ?? 0,
    isActive: formData.get('isActive') === 'on',
    showInNavigation: formData.get('showInNavigation') === 'on',
    seoTitle: optionalValue(formData, 'seoTitle'),
    seoDescription: optionalValue(formData, 'seoDescription'),
  });
  if (!result.success) throw new Error('Kategori alanlarını kontrol edin.');

  const duplicate = await prisma.category.findUnique({ where: { slug: result.data.slug } });
  if (duplicate && duplicate.id !== id) throw new Error('Bu kategori adresi zaten kullanılıyor.');
  const duplicatePrefix = await prisma.category.findUnique({ where: { skuPrefix: result.data.skuPrefix } });
  if (duplicatePrefix && duplicatePrefix.id !== id) {
    redirect('/admin/kategoriler?hata=sku-cakismasi');
  }
  await validateParentChange(id, result.data.parentId);

  const data = { ...result.data, slug: result.data.slug || slugify(result.data.name), parentId: result.data.parentId ?? null };
  const category = id
    ? await prisma.category.update({ where: { id }, data })
    : await prisma.category.create({ data });
  await prisma.auditLog.create({
    data: {
      userId: admin.id,
      action: id ? 'category_updated' : 'category_created',
      entity: 'Category',
      entityId: category.id,
      metadata: JSON.stringify({ slug: category.slug, parentId: category.parentId, showInNavigation: category.showInNavigation }),
    },
  });

  revalidatePath('/', 'layout');
}

export async function toggleCategoryActive(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const category = await prisma.category.findUnique({ where: { id }, select: { id: true, isActive: true } });
  if (!category) throw new Error('Kategori bulunamadı.');
  await prisma.$transaction([
    prisma.category.update({ where: { id }, data: { isActive: !category.isActive } }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: category.isActive ? 'category_deactivated' : 'category_activated',
        entity: 'Category',
        entityId: category.id,
      },
    }),
  ]);
  revalidatePath('/', 'layout');
}