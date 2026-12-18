import { prisma } from '@/lib/prisma';
import { removedProjectImage, resolveProjectPageImage } from '@/lib/project-page-images';

export const projectPageSlugs = ['mimari-tasarim', 'ic-mimari-tasarim', 'maliyet-yonetimi'] as const;
export type ProjectPageSlug = (typeof projectPageSlugs)[number];
export type ProjectPageField =
  | 'title'
  | 'content'
  | 'image1'
  | 'image2'
  | 'image3'
  | 'intro'
  | 'requestHeading'
  | 'requestHeadingGoldLine'
  | 'drawingHeading'
  | 'drawingContent'
  | 'additionalContent1'
  | 'additionalContent2'
  | 'videoUrl'
  | 'videoEnabled';

export function projectPageSettingKey(slug: ProjectPageSlug, field: ProjectPageField) {
  return `project_page_${slug.replaceAll('-', '_')}_${field}`;
}

export const projectPageImageSettingKeys = projectPageSlugs.flatMap((slug) => [
  projectPageSettingKey(slug, 'image1'),
  projectPageSettingKey(slug, 'image2'),
  projectPageSettingKey(slug, 'image3'),
]);

export type ProjectPageData = {
  slug: ProjectPageSlug;
  title: string;
  intro: string;
  requestHeading: string;
  requestHeadingGoldLine: number;
  drawingHeading: string;
  drawingContent: string;
  additionalContent1: string;
  additionalContent2: string;
  videoUrl: string;
  videoEnabled: boolean;
  images: Array<{ id: string | null; url: string | null }>;
};

export async function getProjectPages(): Promise<ProjectPageData[]> {
  const settings = await prisma.siteSetting.findMany({
    where: { key: { in: projectPageSlugs.flatMap((slug) => [
      projectPageSettingKey(slug, 'title'),
      projectPageSettingKey(slug, 'content'),
      ...(['image1', 'image2', 'image3', 'intro', 'requestHeading', 'requestHeadingGoldLine', 'drawingHeading', 'drawingContent', 'additionalContent1', 'additionalContent2', 'videoUrl', 'videoEnabled'] as const)
        .map((field) => projectPageSettingKey(slug, field)),
    ]) } },
    select: { key: true, value: true },
  });
  const values = new Map(settings.map((setting) => [setting.key, setting.value]));
  const imageIds = projectPageImageSettingKeys
    .map((key) => values.get(key))
    .filter((id): id is string => Boolean(id) && id !== removedProjectImage);
  const assets = imageIds.length
    ? await prisma.mediaAsset.findMany({ where: { id: { in: imageIds } }, select: { id: true, url: true } })
    : [];
  const assetsById = new Map(assets.map((asset) => [asset.id, asset.url]));

  return projectPageSlugs.map((slug) => {
    const imageIds = (['image1', 'image2', 'image3'] as const).map((field) => values.get(projectPageSettingKey(slug, field)) || null);
    const requestHeading = values.get(projectPageSettingKey(slug, 'requestHeading'))
      ?? (slug === 'ic-mimari-tasarim'
        ? 'Daire içi isteklerinizi belirtin'
        : slug === 'maliyet-yonetimi'
          ? 'PROJE MALİYETİNİ\nYÖNETELİM'
          : 'ÖLÇÜ KROKİSİ\nİMAR DURUMU\nVAZİYET PLANI');
    const savedGoldLine = Number(values.get(projectPageSettingKey(slug, 'requestHeadingGoldLine')));
    const defaultGoldLine = slug === 'ic-mimari-tasarim' ? 0 : 1;
    const requestHeadingGoldLine = Number.isInteger(savedGoldLine)
      && savedGoldLine >= 0
      && savedGoldLine < requestHeading.split('\n').length
      ? savedGoldLine
      : Math.min(defaultGoldLine, requestHeading.split('\n').length - 1);
    return {
      slug,
      title: values.get(projectPageSettingKey(slug, 'title')) ?? '',
      intro: values.get(projectPageSettingKey(slug, 'intro')) ?? 'Arsa bilgilerini ve imar durumunu gönderin',
      requestHeading,
      requestHeadingGoldLine,
      drawingHeading: values.get(projectPageSettingKey(slug, 'drawingHeading')) ?? 'Tüm Projeleri Çizelim',
      drawingContent: values.get(projectPageSettingKey(slug, 'drawingContent')) ?? values.get(projectPageSettingKey(slug, 'content')) ?? '',
      additionalContent1: values.get(projectPageSettingKey(slug, 'additionalContent1')) ?? '',
      additionalContent2: values.get(projectPageSettingKey(slug, 'additionalContent2')) ?? '',
      videoUrl: values.get(projectPageSettingKey(slug, 'videoUrl')) ?? '',
      videoEnabled: values.get(projectPageSettingKey(slug, 'videoEnabled')) === 'true',
      images: imageIds.map((id, index) => resolveProjectPageImage(slug, index, id, id ? assetsById.get(id) ?? null : null)),
    };
  });
}
