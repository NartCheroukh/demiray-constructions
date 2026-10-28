'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

const reviewSchema = z.object({
  id: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  reviewerName: z.string().trim().max(80),
  content: z.string().trim().min(5).max(3000),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
});

export async function updateProjectReview(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error('Yorum alanlarını kontrol edin.');
  const review = await prisma.projectReview.update({
    where: { id: parsed.data.id },
    data: { rating: parsed.data.rating, reviewerName: parsed.data.reviewerName || null, content: parsed.data.content, status: parsed.data.status },
    select: { id: true, categorySlug: true, product: { select: { slug: true } }, status: true },
  });
  await prisma.auditLog.create({ data: { userId: admin.id, action: 'project_review_updated', entity: 'ProjectReview', entityId: review.id, metadata: JSON.stringify({ status: review.status }) } });
  revalidatePath('/admin/yorumlar');
  if (review.categorySlug) revalidatePath(`/proje-yonetimi/${review.categorySlug}`);
  if (review.product) revalidatePath(`/urun/${review.product.slug}`);
}

export async function deleteProjectReview(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const review = await prisma.projectReview.findUnique({ where: { id }, select: { id: true, categorySlug: true, product: { select: { slug: true } } } });
  if (!review) throw new Error('Yorum bulunamadı.');
  await prisma.$transaction([
    prisma.projectReview.delete({ where: { id } }),
    prisma.auditLog.create({ data: { userId: admin.id, action: 'project_review_deleted', entity: 'ProjectReview', entityId: id } }),
  ]);
  revalidatePath('/admin/yorumlar');
  if (review.categorySlug) revalidatePath(`/proje-yonetimi/${review.categorySlug}`);
  if (review.product) revalidatePath(`/urun/${review.product.slug}`);
}
