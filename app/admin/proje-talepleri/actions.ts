'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { getStorage } from '@/lib/storage';

const inquiryStatus = z.enum(['NEW', 'REVIEWING', 'ANSWERED', 'COMPLETED']);

export async function updateProjectInquiry(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.string().min(1),
    status: inquiryStatus,
    internalNotes: z.string().max(5000),
    isRead: z.enum(['true', 'false']),
  }).safeParse({
    id: formData.get('id'),
    status: formData.get('status'),
    internalNotes: formData.get('internalNotes') ?? '',
    isRead: formData.get('isRead') ?? 'true',
  });
  if (!parsed.success) throw new Error('Talep alanlarını kontrol edin.');
  await prisma.$transaction([
    prisma.projectInquiry.update({
      where: { id: parsed.data.id },
      data: { status: parsed.data.status, internalNotes: parsed.data.internalNotes || null, isRead: parsed.data.isRead === 'true' },
    }),
    prisma.auditLog.create({ data: { userId: admin.id, action: 'project_inquiry_updated', entity: 'ProjectInquiry', entityId: parsed.data.id } }),
  ]);
  revalidatePath('/admin/proje-talepleri');
}

export async function deleteProjectInquiry(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const inquiry = await prisma.projectInquiry.findUnique({ where: { id }, include: { attachments: true } });
  if (!inquiry) throw new Error('Proje talebi bulunamadı.');
  await prisma.$transaction([
    prisma.projectInquiry.delete({ where: { id } }),
    prisma.auditLog.create({ data: { userId: admin.id, action: 'project_inquiry_deleted', entity: 'ProjectInquiry', entityId: id } }),
  ]);
  await Promise.all(inquiry.attachments.map((file) => getStorage().deletePrivate(file.storageKey)));
  revalidatePath('/admin/proje-talepleri');
}
