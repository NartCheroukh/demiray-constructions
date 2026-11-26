'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { WorkbookRow } from '@/lib/catalog-workbook';
import { formatPrice, type CurrencyCode } from '@/lib/utils';

type PreviewRow = WorkbookRow & {
  match: { productId: string; productName: string; variantName: string | null; currentPrice: number | null; currency: CurrencyCode } | null;
  skuConflict: { productName: string; variantName: string | null } | null;
  nameCandidateCount: number;
  nameCandidates: Array<{ productId: string; variantId: string | null; productName: string; variantName: string | null; category: string | null; categoryMatches: boolean; score: number; reason: string }>;
};

const legacyHeadings = ['Kategori', 'Genel adı', 'Ürün kodu', 'Ürün adı', 'TL fiyat', '€ kur', 'Kâr marjı', 'Gümrük 1', 'Nakliye', 'Gümrük 2', 'Nakliye 2', 'Kâr marjı 2', 'Yardımcı', 'Toplam'];
const headings = ['Kategori', 'Genel adı', 'Ürün kodu', 'Ürün adı', 'Marka', 'TL fiyat', '€ kur', 'Kâr marjı', 'Gümrük 1', 'Nakliye', 'Gümrük 2', 'Nakliye 2', 'Kâr marjı 2', 'Boş', 'Toplam'];

export default function CatalogWorkbookPreview({ managementPath = '/admin/urun-fiyat-yonetimi?sekme=eslestirme' }: { managementPath?: string }) {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [batch, setBatch] = useState<{ id: string; reused: boolean } | null>(null);
  const [filter, setFilter] = useState<'all' | 'issues' | 'missing' | 'matched'>('all');
  const [page, setPage] = useState(0);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(''); setRows([]); setBatch(null); setPage(0); setPending(true);
    try {
      const response = await fetch('/api/admin/catalog-preview', { method: 'POST', body: form });
      if (response.redirected) throw new Error('Oturumunuz sona erdi. Yeniden giriş yapın.');
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Önizleme oluşturulamadı.');
      setRows(result.rows);
      setBatch(result.batch);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Önizleme oluşturulamadı.');
    } finally { setPending(false); }
  }
  const filtered = rows.filter((row) => filter === 'all' || (filter === 'issues' && row.issues.length > 0) || (filter === 'missing' && row.price === null) || (filter === 'matched' && row.match));
  const pageSize = 25;

  return (
    <div className="catalog-preview">
      <p>Eski Excel taslaklarında güncel doğrulama ve eşleştirmeyi kullanmak için orijinal dosyayı yeniden yükleyin. Eski taslaktaki elle yapılan değişiklikler yeni taslağa taşınmaz; yeni önizlemeyi tekrar inceleyin.</p>
      <form className="admin-product-form" onSubmit={submit}>
        <label>Excel dosyası (.xlsx, en fazla 5 MB)<input name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required /></label>
        <button className="admin-action-button" disabled={pending}>{pending ? 'Analiz ediliyor…' : 'Güvenli önizleme oluştur'}</button>
      </form>
      {pending && <p role="status">Dosya yükleniyor ve analiz ediliyor…</p>}
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      {batch && <p role="status">{batch.reused ? 'Bu dosya daha önce kaydedildi; mevcut taslaklar korunuyor.' : 'Excel satırları taslak olarak kaydedildi.'} <Link href={`${managementPath}${managementPath.includes('?') ? '&' : '?'}dosya=${encodeURIComponent(batch.id)}`}>Taslakları incele</Link></p>}
      {rows.length > 0 && <>
        <div className="catalog-preview-stats">
          <span><strong>{rows.length}</strong> SKU satırı</span>
          <span><strong>{rows.filter((row) => row.match).length}</strong> SKU eşleşmesi</span>
          <span><strong>{rows.filter((row) => !row.match && row.price && !row.issues.length).length}</strong> fiyatlı eşleşmeyen</span>
          <span><strong>{rows.filter((row) => row.price).length}</strong> fiyatlı satır</span>
          <span><strong>{rows.filter((row) => !row.price).length}</strong> fiyatı olmayan</span>
          <span><strong>{rows.filter((row) => row.issues.includes('Dosyada yinelenen SKU')).length}</strong> çakışan satır</span>
          <span><strong>{rows.filter((row) => !row.name).length}</strong> adı eksik</span>
          <span><strong>{rows.filter((row) => row.skuConflict).length}</strong> SKU çakışması (ad uyuşmuyor)</span>
          <span><strong>{rows.filter((row) => row.issues.some((issue) => issue.startsWith('N sütunu F–M'))).length}</strong> uyumsuz toplam</span>
          <span><strong>{rows.filter((row) => row.issues.length > 0).length}</strong> kontrol gerektiren</span>
        </div>
        <p>SKU eşleşmesi öneridir; farklı para birimleri dönüştürülmez. Fiyatlı eşleşmeyenler otomatik yeni ürün kararı değildir.</p>
        <label>Satırları filtrele <select value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(0); }}><option value="all">Tümü</option><option value="issues">Kontrol gerekenler</option><option value="missing">Fiyatı olmayanlar</option><option value="matched">SKU eşleşenler</option></select></label>
        <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Satır / SKU</th><th>Excel ürünü</th><th>Katalog eşleşmesi</th><th>Mevcut fiyat</th><th>Excel fiyatı</th><th>Durum / kaynak</th></tr></thead><tbody>
          {filtered.slice(page * pageSize, (page + 1) * pageSize).map((row) => <tr key={row.row}>
            <td>{row.row} · {row.sku}</td><td>{row.name || 'Ad eksik'}<br /><small>{row.category} · {row.generalName}</small></td>
            <td>{row.match ? <>{row.match.productName}{row.match.variantName ? ` · ${row.match.variantName}` : ''}</> : <>SKU eşleşmesi yok{row.nameCandidateCount > 0 && <details><summary>{row.nameCandidateCount} isim önerisi</summary><ul>{row.nameCandidates.map((candidate) => <li key={`${candidate.productId}:${candidate.variantId ?? ''}`}>{candidate.productName}{candidate.variantName ? ` · ${candidate.variantName}` : ''} · {candidate.category ?? 'Kategorisiz'} · %{candidate.score} · {candidate.reason}</li>)}</ul>{row.nameCandidateCount > 5 && <small>İlk 5 öneri gösteriliyor.</small>}</details>}</>}</td>
            <td>{row.match?.currentPrice != null ? formatPrice(row.match.currentPrice, row.match.currency) : '—'}</td><td>{row.price ? formatPrice(Number(row.price), 'EUR') : '—'}</td>
            <td>{row.issues.length ? row.issues.join('; ') : 'Kontrol edilebilir'}<details><summary>Kaynak sütunlar</summary><dl>{row.source.map((cell, index) => <div key={index}><dt>{(row.source.length === 15 ? headings : legacyHeadings)[index]}</dt><dd>{cell.value === null ? '—' : String(cell.value)}{cell.formula ? ` · =${cell.formula}` : ''}</dd></div>)}</dl></details></td>
          </tr>)}
        </tbody></table></div>
        <div className="bulk-price-actions"><button type="button" className="admin-status-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button><span>{filtered.length ? page + 1 : 0} / {Math.ceil(filtered.length / pageSize)}</span><button type="button" className="admin-status-button" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>Sonraki</button></div>
      </>}
    </div>
  );
}
