'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { saveSiteSettings } from '@/app/admin/ayarlar/actions';
import countryCodes from '@/lib/country-codes.json';
import type { Office, PhoneContact, SiteContactSettings } from '@/lib/site-settings';

type OfficeDraft = Office & { localId: number };
type PhoneDraft = PhoneContact & { localId: number };
type EmailDraft = { localId: number; label: string; value: string };

const countryDisplayNames = new Intl.DisplayNames(['tr'], { type: 'region' });
const countryOptions = (countryCodes as string[])
  .map((code) => ({ code, name: countryDisplayNames.of(code) ?? code }))
  .sort((left, right) => {
    if (left.code === 'TR') return 1;
    if (right.code === 'TR') return -1;
    return left.name.localeCompare(right.name, 'tr');
  });

function defaultPhoneLabel(index: number) {
  return index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`;
}

function defaultEmailLabel(index: number) {
  return index === 0 ? 'E-posta' : `E-posta ${index + 1}`;
}

function createPhoneDrafts(contacts: PhoneContact[]): PhoneDraft[] {
  let lastUsedIndex = -1;
  for (let index = 0; index < contacts.length; index += 1) {
    const contact = contacts[index];
    if (contact.phone.trim() || (contact.label.trim() && contact.label !== defaultPhoneLabel(index)) || contact.countryCode || !contact.whatsappEnabled) {
      lastUsedIndex = index;
    }
  }
  const count = Math.max(1, lastUsedIndex + 1);
  return Array.from({ length: count }, (_, index) => ({
    localId: index,
    ...(contacts[index] ?? {
      label: defaultPhoneLabel(index),
      phone: '',
      countryCode: null,
      whatsappEnabled: true,
    }),
  }));
}

function createEmailDrafts(values: string[], labels: string[]): EmailDraft[] {
  let lastUsedIndex = -1;
  for (let index = 0; index < Math.max(values.length, labels.length); index += 1) {
    if (values[index]?.trim() || (labels[index]?.trim() && labels[index] !== defaultEmailLabel(index))) lastUsedIndex = index;
  }
  const count = Math.max(1, lastUsedIndex + 1);
  return Array.from({ length: count }, (_, index) => ({
    localId: index,
    label: labels[index] ?? defaultEmailLabel(index),
    value: values[index] ?? '',
  }));
}

function normalizeCountrySearch(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export default function SiteSettingsEditor({ settings }: { settings: SiteContactSettings }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ success: boolean; text: string } | null>(null);
  const [offices, setOffices] = useState<OfficeDraft[]>(() => settings.offices.map((office, index) => ({ ...office, localId: index })));
  const [phones, setPhones] = useState<PhoneDraft[]>(() => createPhoneDrafts(settings.phoneContacts));
  const [emails, setEmails] = useState<EmailDraft[]>(() => createEmailDrafts(settings.emails, settings.emailLabels));
  const [countrySearch, setCountrySearch] = useState<Record<number, string>>({});
  const [nextOfficeId, setNextOfficeId] = useState(settings.offices.length);
  const [nextPhoneId, setNextPhoneId] = useState(() => phones.length);
  const [nextEmailId, setNextEmailId] = useState(() => emails.length);

  function submit(formData: FormData) {
    formData.set('offices', JSON.stringify(offices.map(({ name, address, mapUrl }) => ({ name, address, mapUrl }))));
    formData.set('phoneContacts', JSON.stringify(phones.map(({ label, phone, countryCode, whatsappEnabled }) => ({ label, phone, countryCode, whatsappEnabled }))));
    formData.set('emails', JSON.stringify(emails.map(({ label, value }) => ({ label, value }))));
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
        <header className="admin-panel-heading site-office-heading">
          <div><h2>Telefon / WhatsApp numaraları</h2><p>Ülke seçimi telefon kartının haritasını belirler. En fazla 10 numara ekleyebilirsiniz.</p></div>
          <button className="admin-action-button" type="button" disabled={phones.length >= 10 || pending} onClick={() => {
            setPhones((current) => [...current, { localId: nextPhoneId, label: defaultPhoneLabel(current.length), phone: '', countryCode: null, whatsappEnabled: true }]);
            setNextPhoneId((current) => current + 1);
          }}><Plus size={13} /> Numara Ekle</button>
        </header>
        <div className="site-office-list">
          {phones.map((phone, index) => (
            <div className="site-office-card" key={phone.localId}>
              <div className="site-office-card-heading">
                <strong>Telefon {index + 1}</strong>
                <button type="button" className="site-office-remove" disabled={pending} aria-label={`${phone.phone || `Telefon ${index + 1}`} numarasını kaldır`} onClick={() => setPhones((current) => current.filter((item) => item.localId !== phone.localId))}><Trash2 size={14} /> Kaldır</button>
              </div>
              <div className="site-settings-fields">
                <label>Telefon adı<input value={phone.label} maxLength={40} placeholder="Örn. Bosna Hersek" onChange={(event) => setPhones((current) => current.map((item) => item.localId === phone.localId ? { ...item, label: event.target.value } : item))} /></label>
                <label>Telefon numarası<input type="tel" value={phone.phone} maxLength={40} onChange={(event) => setPhones((current) => current.map((item) => item.localId === phone.localId ? { ...item, phone: event.target.value } : item))} /></label>
                <div className="site-settings-country-field">
                  <span>Ülke</span>
                  <input
                    type="search"
                    aria-label={`${phone.label || `Telefon ${index + 1}`} için ülke ara`}
                    placeholder="Ülke ara..."
                    value={countrySearch[phone.localId] ?? ''}
                    onChange={(event) => setCountrySearch((current) => ({ ...current, [phone.localId]: event.target.value }))}
                  />
                  <select
                    aria-label={`${phone.label || `Telefon ${index + 1}`} ülkesi`}
                    value={phone.countryCode ?? ''}
                    onChange={(event) => setPhones((current) => current.map((item) => item.localId === phone.localId ? { ...item, countryCode: event.target.value || null } : item))}
                  >
                    <option value="">Ülke seçin</option>
                    {countryOptions
                      .filter(({ code, name }) => {
                        const query = normalizeCountrySearch(countrySearch[phone.localId] ?? '');
                        return code === phone.countryCode || !query || normalizeCountrySearch(name).includes(query) || code.toLocaleLowerCase('tr-TR').includes(query);
                      })
                      .map(({ code, name }) => <option value={code} key={code}>{name} ({code})</option>)}
                  </select>
                </div>
                <label className="site-settings-toggle">
                  <input type="checkbox" checked={phone.whatsappEnabled} onChange={(event) => setPhones((current) => current.map((item) => item.localId === phone.localId ? { ...item, whatsappEnabled: event.target.checked } : item))} />
                  WhatsApp aktif
                </label>
              </div>
            </div>
          ))}
          {phones.length === 0 && <p className="admin-empty-state">Henüz telefon numarası eklenmedi.</p>}
        </div>
      </section>

      <section className="site-settings-group">
        <header className="admin-panel-heading site-office-heading">
          <div><h2>E-posta adresleri</h2><p>En fazla 10 e-posta adresi ekleyebilirsiniz.</p></div>
          <button className="admin-action-button" type="button" disabled={emails.length >= 10 || pending} onClick={() => {
            setEmails((current) => [...current, { localId: nextEmailId, label: defaultEmailLabel(current.length), value: '' }]);
            setNextEmailId((current) => current + 1);
          }}><Plus size={13} /> E-posta Ekle</button>
        </header>
        <div className="site-office-list">
          {emails.map((email, index) => (
            <div className="site-office-card" key={email.localId}>
              <div className="site-office-card-heading">
                <strong>E-posta {index + 1}</strong>
                <button type="button" className="site-office-remove" disabled={pending} aria-label={`${email.value || `E-posta ${index + 1}`} adresini kaldır`} onClick={() => setEmails((current) => current.filter((item) => item.localId !== email.localId))}><Trash2 size={14} /> Kaldır</button>
              </div>
              <div className="site-settings-fields">
                <label>Etiket<input value={email.label} maxLength={40} placeholder="E-posta / Türkiye" onChange={(event) => setEmails((current) => current.map((item) => item.localId === email.localId ? { ...item, label: event.target.value } : item))} /></label>
                <label>E-posta adresi<input type="email" value={email.value} maxLength={254} onChange={(event) => setEmails((current) => current.map((item) => item.localId === email.localId ? { ...item, value: event.target.value } : item))} /></label>
              </div>
            </div>
          ))}
          {emails.length === 0 && <p className="admin-empty-state">Henüz e-posta adresi eklenmedi.</p>}
        </div>
        <div className="site-settings-fields">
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
