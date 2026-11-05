'use client';

import { Fragment, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { saveSiteSettings } from '@/app/admin/ayarlar/actions';
import type { Office, SiteContactSettings } from '@/lib/site-settings';

type OfficeDraft = Office & { localId: number };

export default function SiteSettingsEditor({ settings }: { settings: SiteContactSettings }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [offices, setOffices] = useState<OfficeDraft[]>(() => settings.offices.map((office, index) => ({ ...office, localId: index })));
  const [nextOfficeId, setNextOfficeId] = useState(settings.offices.length);

  function submit(formData: FormData) {
    formData.set('offices', JSON.stringify(offices.map(({ name, address, mapUrl }) => ({ name, address, mapUrl }))));
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveSiteSettings(formData);
        if (result.error) {
          setMessage({ success: false, text: result.error });
          return;
        }
        setMessage({ success: true, text: result.success ?? 'Site ayarları kaydedildi.' });
        router.refresh();
      } catch (error) {
        setMessage({ success: false, text: error instanceof Error ? error.message : 'Site ayarları kaydedilemedi.' });
      }
    });
  }

  function updateOffice(localId: number, field: keyof Office, value: string) {
    setOffices((current) => current.map((office) => office.localId === localId ? { ...office, [field]: value } : office));
  }

  return (
    <form action={submit} className="admin-panel site-settings-form">
      <section className="site-settings-group">
        <header className="admin-panel-heading">
          <div><h2>Header ve firma</h2><p>Header üst şeridinde ve site genelinde gösterilen bilgiler.</p></div>
        </header>
        <div className="site-settings-fields">
          <label>Firma adı<input name="companyName" defaultValue={settings.companyName} maxLength={120} required /></label>
          <label>Header logo adı<input name="brandName" defaultValue={settings.brandName} maxLength={80} required /></label>
          <label>Header logo alt başlığı<input name="brandSubtitle" defaultValue={settings.brandSubtitle} maxLength={100} /></label>
          <label className="site-settings-wide">Header duyuru metni<input name="headerAnnouncement" defaultValue={settings.headerAnnouncement} maxLength={180} /></label>
        </div>
      </section>

      <section className="site-settings-group">
        <header className="admin-panel-heading">
          <div><h2>Telefon, WhatsApp ve e-posta</h2><p>Her iletişim türü için en fazla üç bilgi ve özel etiket ekleyebilirsiniz. Boş alanlar sitede gösterilmez.</p></div>
        </header>
        <div className="site-settings-fields">
          {[0, 1, 2].map((index) => (
            <Fragment key={`phone-${index}`}>
              <label>Telefon {index + 1} etiketi
                <input name={`phoneLabel${index + 1}`} defaultValue={settings.phoneLabels[index] ?? ''} maxLength={40} placeholder="Telefon / Türkiye" />
              </label>
              <label>Telefon {index + 1} numarası
                <input name={`phone${index + 1}`} type="tel" defaultValue={settings.phones[index] ?? ''} maxLength={40} />
              </label>
            </Fragment>
          ))}
          {[0, 1, 2].map((index) => (
            <Fragment key={`whatsapp-${index}`}>
              <label>WhatsApp {index + 1} etiketi
                <input name={`whatsappLabel${index + 1}`} defaultValue={settings.whatsappLabels[index] ?? ''} maxLength={40} placeholder="WhatsApp / Türkiye" />
              </label>
              <label>WhatsApp {index + 1} numarası
                <input name={`whatsapp${index + 1}`} type="tel" defaultValue={settings.whatsapps[index] ?? ''} maxLength={40} />
              </label>
            </Fragment>
          ))}
          {[0, 1, 2].map((index) => (
            <Fragment key={`email-${index}`}>
              <label>E-posta {index + 1} etiketi
                <input name={`emailLabel${index + 1}`} defaultValue={settings.emailLabels[index] ?? ''} maxLength={40} placeholder="E-posta / Türkiye" />
              </label>
              <label>E-posta {index + 1} adresi
                <input name={`email${index + 1}`} type="email" defaultValue={settings.emails[index] ?? ''} maxLength={254} />
              </label>
            </Fragment>
          ))}
          <label>Çalışma saatleri<input name="workingHours" defaultValue={settings.workingHours} maxLength={160} /></label>
        </div>
      </section>

      <section className="site-settings-group">
        <header className="admin-panel-heading site-office-heading">
          <div><h2>Ofisler ve adresler</h2><p>Web sitesindeki iletişim alanında listelenir; ofis ekleyebilir veya kaldırabilirsiniz.</p></div>
          <button
            className="admin-action-button"
            type="button"
            disabled={offices.length >= 20 || pending}
            onClick={() => {
              setOffices((current) => [...current, { localId: nextOfficeId, name: '', address: '', mapUrl: '' }]);
              setNextOfficeId((current) => current + 1);
            }}
          ><Plus size={13} /> Ofis Ekle</button>
        </header>
        <div className="site-office-list">
          {offices.map((office, index) => (
            <div className="site-office-card" key={office.localId}>
              <div className="site-office-card-heading">
                <strong>Ofis {index + 1}</strong>
                <button
                  type="button"
                  className="site-office-remove"
                  disabled={pending}
                  aria-label={`${office.name || `Ofis ${index + 1}`} adresini kaldır`}
                  onClick={() => setOffices((current) => current.filter((item) => item.localId !== office.localId))}
                ><Trash2 size={14} /> Kaldır</button>
              </div>
              <div className="site-settings-fields">
                <label>Ofis adı<input value={office.name} maxLength={100} required onChange={(event) => updateOffice(office.localId, 'name', event.target.value)} /></label>
                <label>Adres<input value={office.address} maxLength={300} required onChange={(event) => updateOffice(office.localId, 'address', event.target.value)} /></label>
                <label className="site-settings-wide">Google Maps bağlantısı (isteğe bağlı)
                  <input type="url" value={office.mapUrl} maxLength={500} placeholder="https://" onChange={(event) => updateOffice(office.localId, 'mapUrl', event.target.value)} />
                </label>
              </div>
            </div>
          ))}
          {offices.length === 0 && <p className="admin-empty-state">Henüz ofis eklenmedi.</p>}
        </div>
      </section>

      <div className="site-settings-actions">
        {message && <p className={message.success ? 'admin-form-success' : 'admin-form-error'} role="status">{message.text}</p>}
        <button className="admin-action-button" type="submit" disabled={pending}>{pending ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}</button>
      </div>
    </form>
  );
}
