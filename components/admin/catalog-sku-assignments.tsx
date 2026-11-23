'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { assignCatalogSkus } from '@/app/admin/urun-fiyat-yonetimi/actions';

type Row = {
  id: string;
  updatedAt: string;
  fileName: string;
  rowNumber: number;
  sku: string;
  name: string;
  match: string;
  price: string | null;
  status: string;
  selectable: boolean;
};

export default function CatalogSkuAssignments({ rows }: { rows: Row[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function apply() {
    if (!selected.length || !window.confirm(`${selected.length} kaydın SKU ataması uygulansın mı? Fiyatlar değiştirilmeyecektir.`)) return;
    startTransition(async () => {
      const result = await assignCatalogSkus(rows.filter((row) => selected.includes(row.id)).map(({ id, updatedAt }) => ({ id, updatedAt })));
      setFeedback(result);
      if (result.ok) {
        setSelected([]);
        router.refresh();
      }
    });
  }

  return <>
    <p>Bu işlem yalnızca seçilen eşleşmelere SKU atar; Excel fiyatları uygulanmaz.</p>
    <button className="admin-action-button" type="button" disabled={pending || !selected.length} onClick={apply}>Seçili SKU atamalarını uygula</button>
    {feedback && <p className={feedback.ok ? 'admin-form-success' : 'admin-form-error'} role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
    <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Seç</th><th>Dosya / satır</th><th>SKU</th><th>Ürün</th><th>Eşleşme</th><th>EUR</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>
      {rows.map((row) => <tr key={row.id}><td><input type="checkbox" aria-label={`${row.sku} seç`} disabled={!row.selectable || pending} checked={selected.includes(row.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id))} /></td>
        <td>{row.fileName} · {row.rowNumber}</td><td>{row.sku}</td><td>{row.name || 'Ad eksik'}</td><td>{row.match || '—'}</td><td>{row.price ?? '—'}</td><td>{row.status === 'REJECTED' ? 'Reddedildi' : 'Bekliyor'}</td><td><Link className="admin-product-open" href={`/admin/urun-fiyat-yonetimi/kayit/${row.id}`}>İncele</Link></td></tr>)}
    </tbody></table></div>
  </>;
}
