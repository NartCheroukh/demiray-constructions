import { requireAdmin } from '@/lib/admin-access';
import { getSiteContactSettings } from '@/lib/site-settings';
import SiteSettingsEditor from '@/components/admin/site-settings-editor';

export default async function AdminSiteSettings() {
  await requireAdmin();
  const settings = await getSiteContactSettings();

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />İÇERİK YÖNETİMİ</p><h1>Site Ayarları</h1></div>
        <span>Header ve iletişim bilgileri</span>
      </header>
      <SiteSettingsEditor settings={settings} />
    </div>
  );
}
