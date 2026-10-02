'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

export type InitialVariant = { id: string; name: string; sku: string | null; price: number | null; salePrice: number | null; stock: number; isActive: boolean };
type Row = { id?: string; name: string; sku: string; price: string; salePrice: string; stock: string; isActive: boolean };

const presetTypes = ['Kalınlık', 'Ölçü', 'Uzunluk', 'Renk', 'Model'];
const toRow = (variant: InitialVariant): Row => ({ id: variant.id, name: variant.name, sku: variant.sku ?? '', price: variant.price?.toString() ?? '', salePrice: variant.salePrice?.toString() ?? '', stock: String(variant.stock), isActive: variant.isActive });
const toNumber = (value: string) => (value.trim() === '' ? null : Number(value.replace(',', '.')));

export default function ProductVariantEditor({ initialType, initialVariants = [] }: { initialType?: string | null; initialVariants?: InitialVariant[] }) {
  const [enabled, setEnabled] = useState(initialVariants.some((variant) => variant.isActive));
  const startsCustom = Boolean(initialType) && !presetTypes.includes(initialType!);
  const [typeChoice, setTypeChoice] = useState(startsCustom ? 'Diğer' : initialType || 'Kalınlık');
  const [customType, setCustomType] = useState(startsCustom ? initialType! : '');
  const [rows, setRows] = useState<Row[]>(initialVariants.map(toRow));

  const type = typeChoice === 'Diğer' ? customType.trim() : typeChoice;
  const payload = JSON.stringify({ enabled, type, items: rows.map((row) => ({ id: row.id, name: row.name, sku: row.sku, price: toNumber(row.price), salePrice: toNumber(row.salePrice), stock: Number(row.stock || 0), isActive: row.isActive })) });

  const update = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  const move = (from: number, to: number) => setRows((current) => {
    if (to < 0 || to >= current.length) return current;
    const next = [...current];
    next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  });

  return (
    <div className="admin-variant-editor">
      <input type="hidden" name="variants" value={payload} />
      <label className="admin-variant-toggle"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Bu ürünün varyantları var</label>
      {enabled && (
        <>
          <div className="admin-variant-type">
            <label>Varyant Türü
              <select value={typeChoice} onChange={(event) => setTypeChoice(event.target.value)}>
                {[...presetTypes, 'Diğer'].map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            {typeChoice === 'Diğer' && <label>Özel Tür Adı<input value={customType} maxLength={60} placeholder="Örn. Renk Tonu" onChange={(event) => setCustomType(event.target.value)} /></label>}
          </div>
          <div className="admin-variant-table" role="table">
            <div className="admin-variant-row admin-variant-head" role="row"><span>Değer</span><span>SKU</span><span>Normal Fiyat</span><span>İndirimli Fiyat</span><span>Stok</span><span>Aktif</span><span>Sıra</span><span>Sil</span></div>
            {rows.map((row, index) => (
              <div className="admin-variant-row" role="row" key={row.id ?? `new-${index}`}>
                <input aria-label="Değer" value={row.name} maxLength={80} placeholder="18 mm" onChange={(event) => update(index, { name: event.target.value })} />
                <input aria-label="SKU" value={row.sku} maxLength={80} onChange={(event) => update(index, { sku: event.target.value })} />
                <input aria-label="Normal Fiyat" type="number" min="0" step="0.01" value={row.price} placeholder="Ürün fiyatı" onChange={(event) => update(index, { price: event.target.value })} />
                <input aria-label="İndirimli Fiyat" type="number" min="0" step="0.01" value={row.salePrice} onChange={(event) => update(index, { salePrice: event.target.value })} />
                <input aria-label="Stok" type="number" min="0" step="1" value={row.stock} onChange={(event) => update(index, { stock: event.target.value })} />
                <input aria-label="Aktif" type="checkbox" checked={row.isActive} onChange={(event) => update(index, { isActive: event.target.checked })} />
                <span className="admin-order-buttons">
                  <span className="admin-order-number">{index + 1}</span>
                  <button type="button" aria-label="Varyantı yukarı taşı" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={13} /></button>
                  <button type="button" aria-label="Varyantı aşağı taşı" disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={13} /></button>
                </span>
                <button type="button" className="admin-variant-remove" aria-label="Varyantı sil" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
          <button className="admin-status-button" type="button" onClick={() => setRows((current) => [...current, { name: '', sku: '', price: '', salePrice: '', stock: '0', isActive: true }])}><Plus size={13} /> VARYANT EKLE</button>
        </>
      )}
    </div>
  );
}
