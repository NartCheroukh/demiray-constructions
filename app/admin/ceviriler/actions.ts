'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { isLocale } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';

const translationSchema = z.object({
  source: z.string().trim().min(1, 'Kaynak metin boş olamaz.').max(4000, 'Kaynak metin çok uzun.'),
  locale: z.string().refine(isLocale, 'Desteklenmeyen dil.').refine((value) => value !== 'tr', 'Türkçe kaynak dildir.'),
  value: z.string().trim().min(1, 'Çeviri boş olamaz.').max(4000, 'Çeviri çok uzun.'),
});

const translationKeySchema = z.object({
  source: z.string().trim().min(1).max(4000),
  locale: z.string().refine(isLocale).refine((value) => value !== 'tr'),
});

export async function saveTranslation(input: unknown): Promise<{ success?: string; error?: string }> {
  const admin = await requireAdmin();
  const result = translationSchema.safeParse(input);
  if (!result.success) return { error: result.error.issues[0]?.message ?? 'Çeviri bilgilerini kontrol edin.' };

  const { source, locale, value } = result.data;
  await prisma.$transaction([
    prisma.siteTranslation.upsert({
      where: { source_locale: { source, locale } },
      create: { source, locale, value },
      update: { value },
    }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'site_translation_saved',
        entity: 'SiteTranslation',
        metadata: JSON.stringify({ source, locale }),
      },
    }),
  ]);
  revalidatePath('/admin/ceviriler');
  return { success: 'Çeviri kaydedildi.' };
}

export async function deleteTranslation(input: unknown): Promise<{ success?: string; error?: string }> {
  const admin = await requireAdmin();
  const result = translationKeySchema.safeParse(input);
  if (!result.success) return { error: result.error.issues[0]?.message ?? 'Çeviri bilgilerini kontrol edin.' };

  const { source, locale } = result.data;
  await prisma.$transaction([
    prisma.siteTranslation.deleteMany({ where: { source, locale } }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'site_translation_deleted',
        entity: 'SiteTranslation',
        metadata: JSON.stringify({ source, locale }),
      },
    }),
  ]);
  revalidatePath('/admin/ceviriler');
  return { success: 'Çeviri silindi.' };
}
