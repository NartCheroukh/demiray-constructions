import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { getProformaCompanySettings } from '@/lib/proforma';
import { saveProformaSettingsAction } from '../actions';

export default async function ProformaSettingsPage(props: { searchParams: Promise<{ saved?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const settings = await getProformaCompanySettings();
  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />BELGE ŞABLONU</p><h1>Proforma Ayarları</h1></div>
        <Link className="admin-action-button" href="/admin/proforma">Proforma listesine dön</Link>
      </header>
      {searchParams.saved === '1' && <p className="proforma-notice is-success" role="status">Proforma ayarları kaydedildi.</p>}
      <form action={saveProformaSettingsAction} className="admin-panel proforma-settings-form">
        <p>Bu bilgiler yalnızca yeni oluşturulan PDF belgelerine kopyalanır. Mevcut proformaların kayıtlı PDF ve belge görüntüsü değişmez.</p>
        <div className="proforma-field-grid">
          <label>Şirket unvanı<input name="companyName" required maxLength={120} defaultValue={settings.companyName} /></label>
          <label>Alt başlık<input name="subtitle" maxLength={180} defaultValue={settings.subtitle} /></label>
          <label>Telefon<input name="phone" maxLength={50} defaultValue={settings.phone} /></label>
          <label>E-posta<input name="email" type="email" maxLength={254} defaultValue={settings.email} /></label>
          <label>Vergi dairesi<input name="taxOffice" maxLength={100} defaultValue={settings.taxOffice} /></label>
          <label>Vergi numarası<input name="taxNumber" maxLength={50} defaultValue={settings.taxNumber} /></label>
          <label className="proforma-address-field">Şirket adresi<textarea name="address" maxLength={1200} rows={3} defaultValue={settings.address} /></label>
          <label>Logo yolu<input name="logoPath" required maxLength={200} defaultValue={settings.logoPath} /><small>Yalnızca proje içindeki public dosyaları. Örnek: /demiray-logo.svg</small></label>
          <label className="proforma-address-field">Belge dipnotu<textarea name="footerNote" maxLength={600} rows={3} defaultValue={settings.footerNote} /></label>
        </div>
        <button className="admin-action-button proforma-primary-action" type="submit">Ayarları kaydet</button>
      </form>
    </div>
  );
}
