'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { projectPageSettingKey, projectPageSlugs } from '@/lib/project-pages';
import { removedProjectImage } from '@/lib/project-page-images';
import { costPlanVideoSchema } from '@/lib/project-page-video';

const projectPageSchema = z.object({
  slug: z.enum(projectPageSlugs),
  title: z.string().trim().min(1).max(160),
  intro: z.string().max(20000),
  requestHeading: z.string().trim().min(1).max(240),
  requestHeadingGoldLine: z.coerce.number().int().min(0).max(239),
  drawingHeading: z.string().trim().min(1).max(160),
  drawingContent: z.string().max(20000),
  additionalContent1: z.string().max(20000),
  additionalContent2: z.string().max(20000),
  image1: z.string().max(100),
  image2: z.string().max(100),
  image3: z.string().max(100),
});

export async function saveProjectPage(formData: FormData): Promise<{ success?: string; error?: string }> {
  const admin = await requireAdmin();
  const result = projectPageSchema.safeParse({
    slug: formData.get('slug'),
    title: formData.get('title'),
    intro: formData.get('intro'),
    requestHeading: formData.get('requestHeading'),
    requestHeadingGoldLine: formData.get('requestHeadingGoldLine'),
    drawingHeading: formData.get('drawingHeading'),
    drawingContent: formData.get('drawingContent'),
    additionalContent1: formData.get('additionalContent1'),
    additionalContent2: formData.get('additionalContent2'),
    image1: formData.get('image1') ?? '',
    image2: formData.get('image2') ?? '',
    image3: formData.get('image3') ?? '',
  });
  if (!result.success) return { error: 'Metin ve görsel alanlarını kontrol edin.' };

  const { slug, title, intro, requestHeading, requestHeadingGoldLine, drawingHeading, drawingContent, additionalContent1, additionalContent2, image1, image2, image3 } = result.data;
  const video = slug === 'maliyet-yonetimi'
    ? costPlanVideoSchema.safeParse({ videoUrl: formData.get('videoUrl'), videoEnabled: formData.get('videoEnabled') })
    : null;
  if (video && !video.success) {
    return { error: 'Geçerli bir YouTube video bağlantısı girin; videoyu etkinleştirmek için bağlantı gereklidir.' };
  }
  if (requestHeadingGoldLine >= requestHeading.split('\n').length) {
    return { error: 'Altın renkte gösterilecek başlık satırını seçin.' };
  }
  if (slug !== 'maliyet-yonetimi' && [image1, image2, image3].includes(removedProjectImage)) {
    return { error: 'Seçilen görselleri kontrol edin.' };
  }
  const imageIds = (slug === 'maliyet-yonetimi' ? [image1] : [image1, image2, image3])
    .filter((id) => Boolean(id) && id !== removedProjectImage);
  if (imageIds.length) {
    const assets = await prisma.mediaAsset.findMany({ where: { id: { in: imageIds } }, select: { id: true } });
    if (assets.length !== new Set(imageIds).size) return { error: 'Seçilen görsellerden biri artık mevcut değil.' };
  }

  await prisma.$transaction([
    ...([
      ['title', title],
      ['intro', intro],
      ['requestHeading', requestHeading],
      ['requestHeadingGoldLine', String(requestHeadingGoldLine)],
      ['drawingHeading', drawingHeading],
      ['drawingContent', drawingContent],
      ['additionalContent1', additionalContent1],
      ['additionalContent2', additionalContent2],
      ['image1', image1],
      ['image2', image2],
      ['image3', image3],
      ...(video?.success ? [['videoUrl', video.data.videoUrl], ['videoEnabled', video.data.videoEnabled]] as const : []),
    ] as const).filter(([field]) => slug !== 'maliyet-yonetimi' || (field !== 'image2' && field !== 'image3')).map(([field, value]) => prisma.siteSetting.upsert({
      where: { key: projectPageSettingKey(slug, field) },
      create: { key: projectPageSettingKey(slug, field), value },
      update: { value },
    })),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'project_page_updated',
        entity: 'ProjectPage',
        entityId: slug,
        metadata: JSON.stringify({ imageCount: imageIds.length }),
      },
    }),
  ]);
  revalidatePath(`/proje-yonetimi/${slug}`);
  revalidatePath('/admin/proje-yonetimi');
  return { success: 'Değişiklikler kaydedildi.' };
}
