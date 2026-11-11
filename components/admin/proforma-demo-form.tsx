'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createDemoProformaAction } from '@/app/admin/proforma/actions';

type DemoItem = {
  name: string;
  sku: string;
  variant: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: number;
};

const initialItems: DemoItem[] = [{
  name: 'Örnek Yapı Malzemesi',
  sku: 'DEMO-001',
  variant: '',
  quantity: 2,
  unit: 'adet',
  unitPrice: 1000,
  vatRate: 20,
}];

export default function ProformaDemoForm() {
  const [items, setItems] = useState(initialItems);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [shippingAmount, setShippingAmount] = useState(0);
  const [currencyCode, setCurrencyCode] = useState<'TRY' | 'EUR' | 'USD' | 'GBP'>('TRY');

  const subtotal = items.reduce((sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity, 0);
  const boundedDiscount = Math.min(Math.round(discountAmount * 100), subtotal);
  let allocatedDiscount = 0;
  const tax = items.reduce((sum, item, index) => {
    const lineSubtotal = Math.round(item.unitPrice * 100) * item.quantity;
    const lineDiscount = index === items.length - 1
      ? boundedDiscount - allocatedDiscount
      : subtotal === 0 ? 0 : Math.round(boundedDiscount * lineSubtotal / subtotal);
    allocatedDiscount += lineDiscount;
    return sum + Math.round((lineSubtotal - lineDiscount) * item.vatRate / 100);
  }, 0);
  const total = subtotal - boundedDiscount + tax + Math.round(shippingAmount * 100);
  const money = (cents: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currencyCode }).format(cents / 100);

  function updateItem(index: number, patch: Partial<DemoItem>) {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function updateCurrency(value: string) {
    if (value === 'TRY' || value === 'EUR' || value === 'USD' || value === 'GBP') setCurrencyCode(value);
  }

  return (
    <form action={createDemoProformaAction} className="proforma-form">
      <section className="admin-panel proforma-form-panel">
        <h2>Demo müşteri bilgileri</h2>
        <p className="proforma-helper">Bu form yalnızca DEMO kaydı oluşturur; müşteri ve sipariş tablolarına yazmaz.</p>
        <div className="proforma-field-grid">
          <label>Ad soyad<input name="customerName" required maxLength={180} defaultValue="Demo Müşteri" /></label>
          <label>Şirket unvanı<input name="companyName" maxLength={180} placeholder="İsteğe bağlı" /></label>
          <label>E-posta<input name="email" type="email" maxLength={254} defaultValue="demo@example.invalid" /></label>
          <label>Telefon<input name="phone" maxLength={50} placeholder="+90 ..." /></label>
          <label>Vergi dairesi<input name="taxOffice" maxLength={100} /></label>
          <label>Vergi numarası<input name="taxNumber" maxLength={50} /></label>
          <label>Para birimi<select name="currencyCode" value={currencyCode} onChange={(event) => updateCurrency(event.target.value)}><option value="TRY">TRY · Türk Lirası</option><option value="EUR">EUR · Euro</option><option value="USD">USD · US Dollar</option><option value="GBP">GBP · Pound Sterling</option></select></label>
        </div>
        <div className="proforma-field-grid proforma-address-grid">
          <label>Fatura adresi<textarea name="billingAddress" required maxLength={1200} rows={3} defaultValue={'Demo Mahallesi, Test Caddesi No: 1\nDüzce, Türkiye'} /></label>
          <label>Teslimat adresi<textarea name="deliveryAddress" required maxLength={1200} rows={3} defaultValue={'Demo Mahallesi, Test Caddesi No: 1\nDüzce, Türkiye'} /></label>
        </div>
      </section>

      <section className="admin-panel proforma-form-panel">
        <header className="proforma-section-heading">
          <div><h2>Ürünler</h2><p className="proforma-helper">Birim fiyat KDV hariçtir. Her ürünün KDV oranı ayrı hesaplanır.</p></div>
          <button className="admin-action-button" type="button" onClick={() => setItems((current) => [...current, { name: '', sku: '', variant: '', quantity: 1, unit: 'adet', unitPrice: 0, vatRate: 20 }])}><Plus size={14} /> Ürün ekle</button>
        </header>
        <input type="hidden" name="items" value={JSON.stringify(items)} />
        <div className="proforma-item-list">
          {items.map((item, index) => (
            <fieldset className="proforma-item-editor" key={index}>
              <legend>Ürün {index + 1}</legend>
              <label>Ürün adı<input required maxLength={180} value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} /></label>
              <label>Ürün kodu<input maxLength={80} value={item.sku} onChange={(event) => updateItem(index, { sku: event.target.value })} /></label>
              <label>Varyant<input maxLength={120} value={item.variant} onChange={(event) => updateItem(index, { variant: event.target.value })} /></label>
              <label>Miktar<input type="number" min="1" max="100000" step="1" required value={item.quantity} onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })} /></label>
              <label>Birim<input required maxLength={30} value={item.unit} onChange={(event) => updateItem(index, { unit: event.target.value })} /></label>
              <label>Birim fiyat<input type="number" min="0" max="1000000000" step="0.01" required value={item.unitPrice} onChange={(event) => updateItem(index, { unitPrice: Number(event.target.value) })} /></label>
              <label>KDV %<input type="number" min="0" max="100" step="0.01" required value={item.vatRate} onChange={(event) => updateItem(index, { vatRate: Number(event.target.value) })} /></label>
              <button className="proforma-remove-item" type="button" aria-label={`Ürün ${index + 1} satırını kaldır`} disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></button>
            </fieldset>
          ))}
        </div>
      </section>

      <section className="admin-panel proforma-form-panel">
        <h2>İndirim, kargo ve toplam</h2>
        <div className="proforma-field-grid proforma-total-fields">
          <label>İndirim<input type="number" name="discountAmount" min="0" max="1000000000" step="0.01" value={discountAmount} onChange={(event) => setDiscountAmount(Number(event.target.value))} /></label>
          <label>Kargo<input type="number" name="shippingAmount" min="0" max="1000000000" step="0.01" value={shippingAmount} onChange={(event) => setShippingAmount(Number(event.target.value))} /></label>
        </div>
        <dl className="proforma-live-totals">
          <div><dt>Ara toplam</dt><dd>{money(subtotal)}</dd></div>
          <div><dt>İndirim</dt><dd>− {money(boundedDiscount)}</dd></div>
          <div><dt>KDV</dt><dd>{money(tax)}</dd></div>
          <div><dt>Kargo</dt><dd>{money(Math.round(shippingAmount * 100))}</dd></div>
          <div><dt>Genel toplam</dt><dd>{money(total)}</dd></div>
        </dl>
        <button className="admin-action-button proforma-primary-action" type="submit">PDF oluştur ve önizle</button>
      </section>
    </form>
  );
}
