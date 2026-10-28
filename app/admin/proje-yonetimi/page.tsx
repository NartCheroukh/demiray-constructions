import ProjectPageEditor from '@/components/admin/project-page-editor';
import { requireAdmin } from '@/lib/admin-access';
import { getProjectPages } from '@/lib/project-pages';

export default async function AdminProjectPages() {
  await requireAdmin();
  const pages = await getProjectPages();

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />İÇERİK YÖNETİMİ</p><h1>Proje Yönetimi</h1></div>
        <span>Proje sayfaları</span>
      </header>
      <ProjectPageEditor pages={pages} />
    </div>
  );
}
