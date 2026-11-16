'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { isLocale } from '@/lib/i18n';
import { getDeepLUsage, hashTranslationSource } from '@/lib/deepl';
import { errorMetadata, recordTranslationError, translateTextWithDeepLService } from '@/lib/translation-service';
import { prisma } from '@/lib/prisma';
import { projectPageSettingKey, projectPageSlugs, type ProjectPageField } from '@/lib/project-pages';
import { invalidateStoredTranslations } from '@/lib/site-translations';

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
  const sourceHash = hashTranslationSource(source);
  await prisma.$transaction([
    prisma.siteTranslation.upsert({
      where: { source_locale: { source, locale } },
      create: { source, locale, value, sourceHash, isManual: true, provider: 'MANUAL' },
      update: { value, sourceHash, isManual: true, provider: 'MANUAL', translatedAt: null },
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
  invalidateStoredTranslations(locale);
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
  invalidateStoredTranslations(locale);
  revalidatePath('/admin/ceviriler');
  return { success: 'Çeviri silindi.' };
}

export async function translateTextWithDeepL(input: unknown) {
  await requireAdmin();
  const result = await translateTextWithDeepLService(input);
  if (result.value) revalidatePath('/admin/ceviriler');
  return result;
}

export async function getDeepLUsageForAdmin() {
  await requireAdmin();
  try {
    const usage = await getDeepLUsage();
    return {
      characterCount: usage.characterCount,
      characterLimit: usage.characterLimit,
      charactersRemaining: usage.charactersRemaining,
      error: null,
    };
  } catch (error) {
    await recordTranslationError('tr', '', error);
    return { characterCount: null, characterLimit: null, charactersRemaining: null, error: errorMetadata(error).message };
  }
}

export async function setLocaleActive(input: unknown) {
  await requireAdmin();
  const result = z.object({
    locale: z.string().refine(isLocale),
    isActive: z.boolean(),
  }).safeParse(input);
  if (!result.success) return { error: 'Dil bilgilerini kontrol edin.' };
  if (result.data.locale === 'tr' && !result.data.isActive) return { error: 'Türkçe kaynak dili kapatılamaz.' };

  await prisma.siteLocale.upsert({
    where: { code: result.data.locale },
    create: { code: result.data.locale, isActive: result.data.isActive },
    update: { isActive: result.data.isActive },
  });
  revalidatePath('/admin/ceviriler');
  revalidatePath('/');
  return { success: 'Dil ayarı güncellendi.' };
}

export async function searchTranslatableContent(input: unknown) {
  await requireAdmin();
  const result = z.string().trim().min(2).max(100).safeParse(input);
  if (!result.success) return { items: [], error: 'Aramak için en az iki karakter girin.' };
  const query = result.data;
  const projectFields: Array<[ProjectPageField, string]> = [
    ['title', 'Başlık'], ['intro', 'Giriş'], ['requestHeading', 'Talep başlığı'],
    ['drawingHeading', 'Bölüm başlığı'], ['drawingContent', 'Bölüm içeriği'],
    ['content', 'İçerik'], ['additionalContent1', 'Ek içerik 1'], ['additionalContent2', 'Ek içerik 2'],
  ];
  const projectKeys = projectPageSlugs.flatMap((slug) => projectFields.map(([field, label]) => ({
    key: projectPageSettingKey(slug, field), label: `Proje · ${slug} · ${label}`, field,
  })));
  const [products, categories, projectSettings] = await Promise.all([
    prisma.product.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { shortDescription: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
          { customsShippingNote: { contains: query, mode: 'insensitive' } },
          { variantType: { contains: query, mode: 'insensitive' } },
          { variants: { some: { isActive: true, name: { contains: query, mode: 'insensitive' } } } },
          { attributes: { some: { OR: [
            { key: { contains: query, mode: 'insensitive' } },
          ] } } },
        ],
      },
      select: {
        name: true,
        shortDescription: true,
        description: true,
        seoTitle: true,
        seoDescription: true,
        customsShippingNote: true,
        variantType: true,
        sku: true,
        brand: { select: { name: true } },
        attributes: { select: { key: true } },
        variants: { where: { isActive: true }, select: { name: true, sku: true } },
      },
      take: 20,
      orderBy: { name: 'asc' },
    }),
    prisma.category.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
          { seoTitle: { contains: query, mode: 'insensitive' } },
          { seoDescription: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: { name: true, description: true, seoTitle: true, seoDescription: true },
      take: 20,
      orderBy: { name: 'asc' },
    }),
    prisma.siteSetting.findMany({
      where: { key: { in: projectKeys.map(({ key }) => key) } },
      select: { key: true, value: true },
    }),
  ]);
  const fieldOptions = (label: string, values: Array<[string, string | null]>, preserve: string[] = []) =>
    values.filter(([, value]) => Boolean(value?.trim()) && value!.length <= 4000)
      .map(([field, source]) => ({ label: `${label} · ${field}`, source: source!, preserve }));
  const items = [
    ...products.flatMap((product) => fieldOptions(`Ürün · ${product.name}`, [
      ['Ürün adı', product.name],
      ['Kısa açıklama', product.shortDescription],
      ['Açıklama', product.description],
      ['SEO başlığı', product.seoTitle],
      ['SEO açıklaması', product.seoDescription],
      ['Gümrük ve sevkiyat notu', product.customsShippingNote],
      ['Varyant seçeneği etiketi', product.variantType],
    ], [product.sku, product.brand?.name ?? ''])),
    ...products.flatMap((product) => product.attributes.flatMap((attribute) => fieldOptions(`Ürün · ${product.name}`, [
      ['Teknik özellik adı', attribute.key],
    ], [product.sku, product.brand?.name ?? '']))),
    ...products.flatMap((product) => product.variants.flatMap((variant) => fieldOptions(`Ürün · ${product.name}`, [
      ['Varyant adı', variant.name],
    ], [product.sku, variant.sku ?? '', product.brand?.name ?? '']))),
    ...categories.flatMap((category) => fieldOptions(`Kategori · ${category.name}`, [
      ['Kategori adı', category.name],
      ['Açıklama', category.description],
      ['SEO başlığı', category.seoTitle],
      ['SEO açıklaması', category.seoDescription],
    ])),
    ...projectSettings.flatMap((setting) => {
      const definition = projectKeys.find(({ key }) => key === setting.key);
      if (!definition) return [];
      const values = definition.field === 'requestHeading' ? setting.value.split('\n') : [setting.value];
      return values
        .map((value) => value.trim())
        .filter((value) => value.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')))
        .flatMap((value) => fieldOptions(definition.label, [['Metin', value]]));
    }),
  ];
  return { items, error: null };
}
