import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { projectPageImageSettingKeys } from '@/lib/project-pages';
import MediaLibrary from '@/components/admin/media-library';

export default async function AdminMediaPage() {
  await requireAdmin();
  const [assets, projectImageSettings] = await Promise.all([
    prisma.mediaAsset.findMany({ orderBy: { createdAt: 'desc' }, take: 300, include: { product: { select: { id: true, name: true } }, productImages: { include: { product: { select: { id: true, name: true } } } } } }),
    prisma.siteSetting.findMany({ where: { key: { in: projectPageImageSettingKeys } }, select: { value: true } }),
  ]);
  const projectImageIds = new Set(projectImageSettings.map((setting) => setting.value));
  return <div className="admin-dashboard"><header className="admin-page-heading"><div><p className="eyebrow"><span />KATALOG YÖNETİMİ</p><h1>Medya</h1></div><span>{assets.length} görsel · en fazla 300 listeleniyor</span></header><section className="admin-panel"><MediaLibrary initialAssets={assets.map((asset) => ({ ...asset, projectPageUsed: projectImageIds.has(asset.id), createdAt: asset.createdAt.toISOString() }))} /></section></div>;
}
