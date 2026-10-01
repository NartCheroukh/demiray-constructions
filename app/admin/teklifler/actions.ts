'use server';

import { QuoteStatus } from '@prisma/client';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin-access';

export async function updateQuote(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: z.string().min(1),
    status: z.nativeEnum(QuoteStatus),
    internalNotes: z.string().max(5000),
  }).safeParse({
    id: formData.get('id'),
    status: formData.get('status'),
    internalNotes: formData.get('internalNotes') ?? '',
  });
  if (!parsed.success) throw new Error('Teklif alanlarını kontrol edin.');

  const quote = await prisma.quoteRequest.findUnique({ where: { id: parsed.data.id }, select: { id: true, status: true } });
  if (!quote) throw new Error('Teklif talebi bulunamadı.');
  await prisma.$transaction([
    prisma.quoteRequest.update({ where: { id: quote.id }, data: { status: parsed.data.status, internalNotes: parsed.data.internalNotes || null } }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'quote_updated',
        entity: 'QuoteRequest',
        entityId: quote.id,
        metadata: JSON.stringify({ from: quote.status, to: parsed.data.status }),
      },
    }),
  ]);
  revalidatePath('/admin/teklifler');
  revalidatePath('/admin');
}