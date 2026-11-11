'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { calculateProformaTotals } from '@/lib/proforma-calculations';
import {
  completeOfflineDemoOrderAction,
  createOfflineDemoPdfAction,
  simulateOfflineDemoEmailAction,
} from '@/app/dev/proforma-demo/actions';

type DemoItem = {
  name: string;
  sku: string;
  variant: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: number;
};

type DemoInput = {
  customerType: 'INDIVIDUAL' | 'CORPORATE';
  customerName: string;
  authorizedPerson: string;
  companyName: string;
  billingEmail: string;
  recipientEmail: string;
  phone: string;
  taxOffice: string;
  taxNumber: string;
  billingAddress: string;
  billingCity: string;
  billingDistrict: string;
  billingCountry: string;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryDistrict: string;
  deliveryCountry: string;
  deliverySameAsBilling: boolean;
  currencyCode: 'TRY' | 'EUR' | 'USD' | 'GBP';
  discountAmount: number;
  shippingAmount: number;
  items: DemoItem[];
};

type DocumentIdentity = { number: string; issuedAt: string; orderNumber?: string; orderDate?: string };
type EmailPreview = { recipient: string; subject: string; body: string; filename: string; simulated: boolean };
type EmailLog = { preview: EmailPreview; status: 'DEMO · GÖNDERİLMEDİ'; createdAt: string };
type DemoRecord = {
  id: string;
  idempotencyKey?: string;
  kind: 'AUTOMATIC' | 'MANUAL';
  orderNumber?: string;
  identity: DocumentIdentity;
  input: DemoInput;
  pdfUrl: string;
  emailLogs: EmailLog[];
};

const initialInput: DemoInput = {
  customerType: 'INDIVIDUAL',
  customerName: '',
  authorizedPerson: '',
  companyName: '',
  billingEmail: '',
  recipientEmail: '',
  phone: '',
  taxOffice: '',
  taxNumber: '',
  billingAddress: '',
  billingCity: '',
  billingDistrict: '',
  billingCountry: 'Türkiye',
  deliveryAddress: '',
  deliveryCity: '',
  deliveryDistrict: '',
  deliveryCountry: 'Türkiye',
  deliverySameAsBilling: false,
  currencyCode: 'TRY',
  discountAmount: 0,
  shippingAmount: 0,
  items: [{ name: '', sku: '', variant: '', quantity: 1, unit: 'adet', unitPrice: 0, vatRate: 20 }],
};

function cloneInput(input: DemoInput): DemoInput {
  return { ...input, items: input.items.map((item) => ({ ...item })) };
}

export default function ProformaOfflineDemo() {
  const [input, setInput] = useState(initialInput);
  const [records, setRecords] = useState<DemoRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [busy, setBusy] = useState<'pdf' | 'order' | 'email' | null>(null);
  const [error, setError] = useState('');
  const objectUrls = useRef(new Set<string>());

  useEffect(() => () => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current.clear();
  }, []);

  const selectedRecord = records.find((record) => record.id === selectedId) ?? null;
  const latestEmail = selectedRecord?.emailLogs[selectedRecord.emailLogs.length - 1] ?? null;
  const totals = useMemo(() => {
    try {
      return calculateProformaTotals(input);
    } catch {
      return null;
    }
  }, [input]);
  const money = (value: number) => new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: input.currencyCode,
  }).format(value);

  function updateField<K extends keyof DemoInput>(key: K, value: DemoInput[K]) {
    setIdempotencyKey('');
    setError('');
    setInput((current) => ({ ...current, [key]: value }));
  }

  function updateItem(index: number, patch: Partial<DemoItem>) {
    setIdempotencyKey('');
    setError('');
    setInput((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item),
    }));
  }

  function addRecord(
    result: { number: string; issuedAt: string; pdfBase64: string; orderNumber?: string },
    kind: DemoRecord['kind'],
    snapshot: DemoInput,
    key?: string,
    email?: EmailPreview,
  ) {
    const pdf = Uint8Array.from(atob(result.pdfBase64), (character) => character.charCodeAt(0));
    const pdfUrl = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    objectUrls.current.add(pdfUrl);
    const record: DemoRecord = {
      id: `${kind}-${result.number}`,
      idempotencyKey: key,
      kind,
      orderNumber: result.orderNumber,
      identity: {
        number: result.number,
        issuedAt: result.issuedAt,
        orderNumber: result.orderNumber,
        orderDate: result.orderNumber ? result.issuedAt : undefined,
      },
      input: cloneInput(snapshot),
      pdfUrl,
      emailLogs: email ? [{ preview: email, status: 'DEMO · GÖNDERİLMEDİ', createdAt: new Date().toISOString() }] : [],
    };
    setRecords((current) => [record, ...current]);
    setSelectedId(record.id);
    return record;
  }

  async function createManualPdf(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('pdf');
    setError('');
    try {
      const result = await createOfflineDemoPdfAction(input);
      addRecord(result, 'MANUAL', input);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'PDF oluşturulamadı.');
    } finally {
      setBusy(null);
    }
  }

  async function completeDemoOrder() {
    if (!paymentVerified) {
      setError('Sipariş tamamlanmadı: demo ödeme doğrulamasını onaylayın.');
      return;
    }
    setBusy('order');
    setError('');
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const existing = records.find((record) => record.idempotencyKey === key);
      if (existing) {
        setSelectedId(existing.id);
        setError('Bu demo sipariş daha önce tamamlandı. Aynı proforma ve e-posta sonucu korundu.');
        return;
      }
      const result = await completeOfflineDemoOrderAction(input, key, paymentVerified);
      addRecord(result, 'AUTOMATIC', input, key, result.email);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Demo sipariş tamamlanamadı.');
    } finally {
      setBusy(null);
    }
  }

  async function simulateEmailAgain() {
    if (!selectedRecord) return;
    setBusy('email');
    setError('');
    try {
      const result = await simulateOfflineDemoEmailAction(selectedRecord.input, selectedRecord.identity);
      setRecords((current) => current.map((record) => record.id === selectedRecord.id
        ? {
          ...record,
          emailLogs: [
            ...record.emailLogs,
            { preview: result, status: 'DEMO · GÖNDERİLMEDİ', createdAt: new Date().toISOString() },
          ],
        }
        : record));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'E-posta simülasyonu başarısız oldu.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="proforma-offline-content">
      <div className="proforma-offline-notice" role="note">
        Geçici demo: bilgiler yalnızca bu sayfa açıkken bellekte tutulur. Yenileme veya kapatma ile silinir; localStorage, Neon, Prisma ve harici servis kullanılmaz.
      </div>

      <form className="proforma-form" onSubmit={createManualPdf}>
        <section className="admin-panel proforma-form-panel">
          <h2>Müşteri ve fatura bilgileri</h2>
          <p className="proforma-helper">Fatura e-postası ve sipariş/proforma gönderim adresi ayrı belirlenebilir.</p>
          <div className="proforma-field-grid">
            <label>Müşteri türü<select value={input.customerType} onChange={(event) => updateField('customerType', event.target.value as DemoInput['customerType'])}><option value="INDIVIDUAL">Bireysel</option><option value="CORPORATE">Kurumsal</option></select></label>
            <label>{input.customerType === 'CORPORATE' ? 'Yetkili kişi' : 'Ad ve soyad'}<input required maxLength={180} value={input.customerName} onChange={(event) => updateField('customerName', event.target.value)} /></label>
            {input.customerType === 'CORPORATE' && <label>Şirket unvanı<input required maxLength={180} value={input.companyName} onChange={(event) => updateField('companyName', event.target.value)} /></label>}
            <label>Telefon<input maxLength={50} value={input.phone} onChange={(event) => updateField('phone', event.target.value)} /></label>
            <label>Fatura e-postası<input type="email" maxLength={254} value={input.billingEmail} onChange={(event) => updateField('billingEmail', event.target.value)} /></label>
            <label>Sipariş / gönderim e-postası<input required type="email" maxLength={254} value={input.recipientEmail} onChange={(event) => updateField('recipientEmail', event.target.value)} /></label>
            {input.customerType === 'CORPORATE' && <>
              <label>Vergi dairesi<input required maxLength={100} value={input.taxOffice} onChange={(event) => updateField('taxOffice', event.target.value)} /></label>
              <label>Vergi numarası<input required maxLength={50} value={input.taxNumber} onChange={(event) => updateField('taxNumber', event.target.value)} /></label>
            </>}
            <label>Para birimi<select value={input.currencyCode} onChange={(event) => updateField('currencyCode', event.target.value as DemoInput['currencyCode'])}><option value="TRY">TRY · Türk Lirası</option><option value="EUR">EUR · Euro</option><option value="USD">USD · US Dollar</option><option value="GBP">GBP · Pound Sterling</option></select></label>
          </div>
          <div className="proforma-field-grid proforma-address-grid">
            <label>Fatura adresi<input required maxLength={1200} value={input.billingAddress} onChange={(event) => updateField('billingAddress', event.target.value)} /></label>
            <label>Fatura ili<input required maxLength={120} value={input.billingCity} onChange={(event) => updateField('billingCity', event.target.value)} /></label>
            <label>Fatura ilçesi<input required maxLength={120} value={input.billingDistrict} onChange={(event) => updateField('billingDistrict', event.target.value)} /></label>
            <label>Fatura ülkesi<input required maxLength={120} value={input.billingCountry} onChange={(event) => updateField('billingCountry', event.target.value)} /></label>
            <label className="proforma-checkbox-field"><input type="checkbox" checked={input.deliverySameAsBilling} onChange={(event) => updateField('deliverySameAsBilling', event.target.checked)} /> Teslimat adresi fatura adresiyle aynı</label>
            <label>Teslimat adresi<input required={!input.deliverySameAsBilling} disabled={input.deliverySameAsBilling} maxLength={1200} value={input.deliverySameAsBilling ? input.billingAddress : input.deliveryAddress} onChange={(event) => updateField('deliveryAddress', event.target.value)} /></label>
            <label>Teslimat ili<input required={!input.deliverySameAsBilling} disabled={input.deliverySameAsBilling} maxLength={120} value={input.deliverySameAsBilling ? input.billingCity : input.deliveryCity} onChange={(event) => updateField('deliveryCity', event.target.value)} /></label>
            <label>Teslimat ilçesi<input required={!input.deliverySameAsBilling} disabled={input.deliverySameAsBilling} maxLength={120} value={input.deliverySameAsBilling ? input.billingDistrict : input.deliveryDistrict} onChange={(event) => updateField('deliveryDistrict', event.target.value)} /></label>
            <label>Teslimat ülkesi<input required={!input.deliverySameAsBilling} disabled={input.deliverySameAsBilling} maxLength={120} value={input.deliverySameAsBilling ? input.billingCountry : input.deliveryCountry} onChange={(event) => updateField('deliveryCountry', event.target.value)} /></label>
          </div>
        </section>

        <section className="admin-panel proforma-form-panel">
          <header className="proforma-section-heading">
            <div><h2>Ürünler</h2><p className="proforma-helper">Birim fiyat KDV hariçtir. Her ürünün vergisi ayrı hesaplanır.</p></div>
            <button className="admin-action-button" type="button" onClick={() => updateField('items', [...input.items, { name: '', sku: '', variant: '', quantity: 1, unit: 'adet', unitPrice: 0, vatRate: 20 }])}><Plus size={14} /> Ürün ekle</button>
          </header>
          <div className="proforma-item-list">
            {input.items.map((item, index) => (
              <fieldset className="proforma-item-editor" key={index}>
                <legend>Ürün {index + 1}</legend>
                <label>Ürün adı<input required maxLength={180} value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} /></label>
                <label>Ürün kodu<input maxLength={80} value={item.sku} onChange={(event) => updateItem(index, { sku: event.target.value })} /></label>
                <label>Ürün varyantı<input maxLength={120} value={item.variant} onChange={(event) => updateItem(index, { variant: event.target.value })} /></label>
                <label>Miktar<input type="number" min="1" max="100000" step="1" required value={item.quantity} onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })} /></label>
                <label>Birim<input required maxLength={30} value={item.unit} onChange={(event) => updateItem(index, { unit: event.target.value })} /></label>
                <label>Birim fiyat<input type="number" min="0" max="1000000000" step="0.01" required value={item.unitPrice} onChange={(event) => updateItem(index, { unitPrice: Number(event.target.value) })} /></label>
                <label>KDV %<input type="number" min="0" max="100" step="0.01" required value={item.vatRate} onChange={(event) => updateItem(index, { vatRate: Number(event.target.value) })} /></label>
                <button className="proforma-remove-item" type="button" aria-label={`Ürün ${index + 1} satırını kaldır`} disabled={input.items.length === 1} onClick={() => updateField('items', input.items.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></button>
              </fieldset>
            ))}
          </div>
        </section>

        <section className="admin-panel proforma-form-panel">
          <h2>İndirim, kargo ve toplam</h2>
          <div className="proforma-field-grid proforma-total-fields">
            <label>İndirim<input type="number" min="0" max="1000000000" step="0.01" value={input.discountAmount} onChange={(event) => updateField('discountAmount', Number(event.target.value))} /></label>
            <label>Kargo<input type="number" min="0" max="1000000000" step="0.01" value={input.shippingAmount} onChange={(event) => updateField('shippingAmount', Number(event.target.value))} /></label>
          </div>
          {totals ? (
            <dl className="proforma-live-totals">
              <div><dt>Ara toplam</dt><dd>{money(totals.subtotal)}</dd></div>
              <div><dt>İndirim</dt><dd>− {money(totals.discountAmount)}</dd></div>
              <div><dt>KDV</dt><dd>{money(totals.taxAmount)}</dd></div>
              <div><dt>Kargo</dt><dd>{money(totals.shippingAmount)}</dd></div>
              <div><dt>Genel toplam</dt><dd>{money(totals.total)}</dd></div>
            </dl>
          ) : <p className="proforma-offline-error">İndirim ara toplamı aşamaz.</p>}
          <div className="proforma-field-grid">
            <button className="admin-action-button" type="submit" disabled={busy !== null || !totals}>{busy === 'pdf' ? 'PDF oluşturuluyor…' : 'Manuel proforma oluştur'}</button>
            <label className="proforma-checkbox-field"><input type="checkbox" checked={paymentVerified} onChange={(event) => setPaymentVerified(event.target.checked)} /> Demo siparişi tamamlandı ve ödeme doğrulandı</label>
            <button className="admin-action-button proforma-primary-action" type="button" onClick={completeDemoOrder} disabled={busy !== null || !totals}>{busy === 'order' ? 'Demo siparişi tamamlanıyor…' : 'Siparişi tamamla · otomatik proforma + demo e-posta'}</button>
            {idempotencyKey && <button className="admin-action-button" type="button" onClick={completeDemoOrder} disabled={busy !== null}>Aynı sipariş için tekrar dene (mükerrer kontrolü)</button>}
            {idempotencyKey && <button className="admin-action-button" type="button" onClick={() => { setIdempotencyKey(''); setError(''); }}>Yeni demo siparişi başlat</button>}
          </div>
          <p className="proforma-helper">Fatura bilgilerinin girilmesi tek başına otomatik akışı başlatmaz. Demo ödeme onayı zorunludur.</p>
        </section>
      </form>

      {error && <p className="proforma-offline-error" role="status">{error}</p>}

      {records.length > 0 && (
        <section className="admin-panel proforma-form-panel">
          <h2>Bu oturumdaki proformalar</h2>
          <div className="proforma-log-list">
            {records.map((record) => (
              <article key={record.id}>
                <strong>{record.kind === 'AUTOMATIC' ? 'OTOMATİK DEMO' : 'MANUEL DEMO'} · {record.identity.number}</strong>
                <span>{record.orderNumber ?? 'Siparişsiz'} · {record.input.customerName}</span>
                <span>DEMO · GÖNDERİLMEDİ</span>
                <button className="admin-action-button" type="button" onClick={() => setSelectedId(record.id)}>Belgeyi aç</button>
              </article>
            ))}
          </div>
        </section>
      )}

      {selectedRecord && (
        <section className="admin-panel proforma-form-panel proforma-offline-result">
          <header className="proforma-section-heading">
            <div>
              <h2>{selectedRecord.kind === 'AUTOMATIC' ? 'Otomatik sipariş proforması' : 'Manuel proforma'} · PDF önizleme</h2>
              <p className="proforma-helper">{selectedRecord.identity.number}{selectedRecord.orderNumber ? ` · Sipariş ${selectedRecord.orderNumber}` : ''} · A4 · Türkçe karakter destekli</p>
              <p className="proforma-helper">E-posta durumu: DEMO · GÖNDERİLMEDİ (gerçek e-posta gönderilmedi)</p>
            </div>
            <a className="admin-action-button proforma-primary-action" href={selectedRecord.pdfUrl} download={`${selectedRecord.identity.number}.pdf`}>PDF indir</a>
          </header>
          <iframe title={`Proforma PDF önizleme ${selectedRecord.identity.number}`} src={selectedRecord.pdfUrl} />
          <div className="proforma-offline-email">
            <button className="admin-action-button" type="button" onClick={simulateEmailAgain} disabled={busy !== null || !selectedRecord.input.recipientEmail}>
              {busy === 'email' ? 'Simülasyon çalışıyor…' : selectedRecord.emailLogs.length ? 'Aynı PDF ile e-posta simülasyonunu yeniden dene' : 'E-posta Gönderimini Test Et'}
            </button>
            {!selectedRecord.input.recipientEmail && <span>E-posta simülasyonu için sipariş e-posta adresi girin.</span>}
          </div>
          {latestEmail && (
            <div className="proforma-offline-email-result" role="status">
              <strong>DEMO · GÖNDERİLMEDİ — mock işlem başarılı, dışarı e-posta gönderilmedi.</strong>
              <dl className="proforma-email-fields">
                <div><dt>Alıcı</dt><dd>{latestEmail.preview.recipient}</dd></div>
                <div><dt>Konu</dt><dd>{latestEmail.preview.subject}</dd></div>
                <div><dt>PDF eki</dt><dd>{latestEmail.preview.filename} · application/pdf</dd></div>
                <div><dt>İçerik</dt><dd><pre>{latestEmail.preview.body}</pre></dd></div>
                <div><dt>Simülasyon geçmişi</dt><dd>{selectedRecord.emailLogs.length} işlem</dd></div>
              </dl>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
