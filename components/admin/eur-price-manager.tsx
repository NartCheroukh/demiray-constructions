'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveEurPrices } from '@/app/admin/urun-fiyat-yonetimi/actions';

export type EurPriceRow = {
  key: string;
  productId: string;
  variantId: string | null;
  sku: string;
  name: string;
  oldLabel: string;
  expectedPrice: string | null;
  productUpdatedAt: string;
  variantPrice?: number | null;
  variantSalePrice?: number | null;
  price: string;
  rowId?: string;
  rowUpdatedAt?: string;
};

function delta(oldPrice: string | null, value: string) {
  if (!oldPrice || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) return '—';
  const cents = (text: string) => {
    const [whole, fraction = ''] = text.replace(',', '.').split('.');
    return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  };
  const difference = cents(value) - cents(oldPrice);
  const absolute = difference < 0 ? -difference : difference;
  return `${difference > 0 ? '+' : difference < 0 ? '-' : ''}${absolute / BigInt(100)},${String(absolute % BigInt(100)).padStart(2, '0')} €`;
}

export default function EurPriceManager({ rows, source }: { rows: EurPriceRow[]; source: 'MANUAL' | 'EXCEL' }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function apply() {
    const chosen = rows.filter((row) => selected.includes(row.key)).map((row) => ({
      productId: row.productId, variantId: row.variantId, sku: row.sku, expectedPrice: row.expectedPrice,
      productUpdatedAt: row.productUpdatedAt, price: source === 'EXCEL' ? row.price : (values[row.key] ?? ''),
      ...(row.variantId ? { variantPrice: row.variantPrice, variantSalePrice: row.variantSalePrice } : {}),
      ...(row.rowId ? { rowId: row.rowId, rowUpdatedAt: row.rowUpdatedAt } : {}),
    }));
    if (!chosen.length || !window.confirm(`${chosen.length} satırdaki EUR fiyatları kaydedilsin mi? Tüm seçim tek işlemde uygulanır.`)) return;
    startTransition(async () => {
      const feedback = await saveEurPrices(chosen, source);
      setResult(feedback);
      if (feedback.ok) { setSelected([]); setValues({}); router.refresh(); }
    });
  }

  return <>
    <p>{source === 'EXCEL' ? 'Yalnızca ürün veya varyant kimliği ve Excel toplam sütunundaki fiyatı doğrulanan satırlar uygulanır. Değiştirilmiş taslak fiyatları manuel ekrandan girin. TRY fiyatları korunur.' : 'Seçilen ürün ve varyantların EUR fiyatlarını girip onaylayın. TRY fiyatları korunur; teklif modundaki ürünler satışa açılmaz.'}</p>
    <button className="admin-action-button" type="button" disabled={pending || !selected.length} onClick={apply}>Seçili EUR fiyatlarını kaydet</button>
    {result && <p className={result.ok ? 'admin-form-success' : 'admin-form-error'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}
    <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Seç</th><th>SKU</th><th>Ürün / varyant</th><th>Eski fiyat</th><th>Yeni EUR fiyatı</th><th>EUR farkı</th></tr></thead><tbody>
      {rows.map((row) => {
        const price = source === 'EXCEL' ? row.price : values[row.key] ?? '';
        return <tr key={row.key}><td><input type="checkbox" aria-label={`${row.sku} fiyatını seç`} checked={selected.includes(row.key)} disabled={pending} onChange={(event) => setSelected((current) => event.target.checked ? [...current, row.key] : current.filter((key) => key !== row.key))} /></td>
          <td>{row.sku}</td><td>{row.name}</td><td>{row.oldLabel}</td><td>{source === 'EXCEL' ? `${price} €` : <input aria-label={`${row.sku} yeni EUR fiyatı`} inputMode="decimal" value={price} onChange={(event) => setValues((current) => ({ ...current, [row.key]: event.target.value }))} placeholder="0,00" />}</td><td>{delta(row.expectedPrice, price)}</td></tr>;
      })}
    </tbody></table></div>
    {!rows.length && <p className="admin-empty-state">Uygun fiyat kaydı bulunamadı.</p>}
  </>;
}
