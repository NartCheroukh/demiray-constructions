'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CatalogColumn, CatalogSheetMapping, WorkbookRow } from '@/lib/catalog-workbook';
import { formatPrice, type CurrencyCode } from '@/lib/utils';

type PreviewRow = WorkbookRow & {
  match: { productId: string; productName: string; variantName: string | null; currentPrice: number | null; currency: CurrencyCode } | null;
  skuConflict: { productName: string; variantName: string | null } | null;
  nameCandidateCount: number;
  normalizedSku: string;
  identity: { matchType: 'exact' | 'fuzzy' } | null;
  nameCandidates: Array<{ productId: string; variantId: string | null; productName: string; variantName: string | null; category: string | null; categoryMatches: boolean; score: number; reason: string }>;
};

const fields: Array<{ key: CatalogColumn; label: string }> = [
  { key: 'sku', label: 'Ürün kodu' }, { key: 'name', label: 'Ürün adı' }, { key: 'variant', label: 'Varyant adı' }, { key: 'price', label: 'EUR satış fiyatı / toplam' },
  { key: 'category', label: 'Ana kategori' }, { key: 'generalName', label: 'Alt kategori' }, { key: 'brand', label: 'Marka' },
  { key: 'unit', label: 'Birim / paket' }, { key: 'tryPrice', label: 'TL fiyat' }, { key: 'conversion', label: 'EUR kur' },
];
const sourceHeadings = ['Kategori', 'Genel adı', 'Ürün kodu', 'Ürün adı', 'Marka', 'Birim / paket', 'TL fiyat', 'EUR kur', '', '', '', '', '', '', '', 'EUR toplam', 'Varyant adı'];
type MappingPrompt = { sheet: string; headerRow: number; columns: CatalogSheetMapping['columns']; headers: Array<{ column: number; label: string }> };
const columnLabel = (column: number) => {
  let result = '';
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
};
function issueContext(row: PreviewRow, issue: string) {
  const field: CatalogColumn = /SKU|kod/i.test(issue) ? 'sku' : /ürün adı/i.test(issue) ? 'name' : 'price';
  const index = field === 'sku' ? 2 : field === 'name' ? 3 : 15;
  const column = row.columns?.[field];
  const value = row.source[index]?.value;
  return `${row.sheet ?? 'Sayfa'} · satır ${row.excelRow ?? row.row} · ${fields.find((item) => item.key === field)?.label ?? field}${column ? ` (${columnLabel(column)})` : ''} · değer: ${value === null || value === undefined ? 'boş' : String(value)}. ${issue}. Çözüm: eşleşmeyi ve kaynak veriyi inceleyin; gerekirse fiyatı taslakta düzeltip onaylayın.`;
}

export default function CatalogWorkbookPreview({ managementPath = '/admin/urun-fiyat-yonetimi?sekme=eslestirme' }: { managementPath?: string }) {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [batch, setBatch] = useState<{ id: string; reused: boolean } | null>(null);
  const [filter, setFilter] = useState<'all' | 'issues' | 'missing' | 'matched'>('all');
  const [page, setPage] = useState(0);
  const [mappingPrompt, setMappingPrompt] = useState<MappingPrompt[]>([]);
  const [mappings, setMappings] = useState<CatalogSheetMapping[]>([]);
  const [templateMessage, setTemplateMessage] = useState('');
  const [skippedSheets, setSkippedSheets] = useState<string[]>([]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const upload = file ?? form.get('file');
    if (!(upload instanceof File) || !upload.size) {
      setError('Bir Excel veya CSV dosyası seçin ya da sürükleyip bırakın.');
      return;
    }
    form.set('file', upload);
    if (mappings.length) form.set('mappings', JSON.stringify(mappings));
    setError(''); setRows([]); setBatch(null); setSkippedSheets([]); setPage(0); setPending(true);
    try {
      const response = await fetch('/api/admin/catalog-preview', { method: 'POST', body: form });
      if (response.redirected) throw new Error('Oturumunuz sona erdi. Yeniden giriş yapın.');
      const result = await response.json();
      if (!response.ok) {
        if (Array.isArray(result.mappingRequired)) {
          setMappingPrompt(result.mappingRequired);
          setMappings(result.mappingRequired.map((item: MappingPrompt) => ({ sheet: item.sheet, headerRow: item.headerRow, columns: item.columns })));
        }
        throw new Error(result.error ?? 'Önizleme oluşturulamadı.');
      }
      setRows(result.rows);
      setBatch(result.batch);
      setSkippedSheets(Array.isArray(result.skippedSheets) ? result.skippedSheets : []);
      setMappingPrompt([]);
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
        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const dropped = event.dataTransfer.files[0];
            if (!dropped) return;
            setFile(dropped);
            setMappings([]); setMappingPrompt([]); setRows([]); setSkippedSheets([]); setBatch(null); setError('');
          }}
        >
          Dosyayı seçin veya buraya sürükleyip bırakın (.xls, .xlsx, .xlsm ya da .csv; en fazla 4 MB; makrolar çalıştırılmaz)
          <input name="file" type="file" accept=".xls,.xlsx,.xlsm,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12,text/csv" onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setMappings([]); setMappingPrompt([]); setRows([]); setSkippedSheets([]); setBatch(null); setError('');
          }} />
          {file && <small>{file.name}</small>}
        </label>
        <button className="admin-action-button" disabled={pending}>{pending ? 'Analiz ediliyor…' : 'Güvenli önizleme oluştur'}</button>
        {mappingPrompt.map((sheet, index) => <fieldset key={sheet.sheet}>
          <legend>{sheet.sheet} · Manuel sütun eşleştirme</legend>
          <label><input type="checkbox" checked={Boolean(mappings[index]?.skip)} onChange={(event) => setMappings((current) => current.map((item, i) => i === index ? { ...item, skip: event.target.checked } : item))} /> Bu sayfayı açıkça atla</label>
          <p>Excel sütun numaralarını kullanın (A=1, B=2). Ürün kodu veya adı zorunludur. Fiyatın EUR olduğu ayrıca doğrulanır.</p>
          <p>Algılanan başlıklar: {sheet.headers.map((item) => `${columnLabel(item.column)}: ${item.label}`).join(' · ') || 'Bulunamadı'}</p>
          <label>Başlık satırı<input type="number" min={1} max={10000} value={mappings[index]?.headerRow ?? sheet.headerRow} onChange={(event) => setMappings((current) => current.map((item, i) => i === index ? { ...item, headerRow: Number(event.target.value) } : item))} /></label>
          {fields.map((field) => <label key={field.key}>{field.label}<input type="number" min={1} max={256} placeholder="Boş: kullanılmaz" value={mappings[index]?.columns[field.key] ?? ''} onChange={(event) => {
            const value = event.target.value;
            setMappings((current) => current.map((item, i) => {
              if (i !== index) return item;
              const columns = { ...item.columns };
              if (value) columns[field.key] = Number(value); else delete columns[field.key];
              return { ...item, columns };
            }));
          }} /></label>)}
        </fieldset>)}
        {mappingPrompt.length > 0 && <div>
          <button type="button" className="admin-status-button" onClick={() => { localStorage.setItem('catalog-column-template', JSON.stringify(mappings)); setTemplateMessage('Eşleştirme bu tarayıcıya kaydedildi.'); }}>Şablonu kaydet</button>
          <button type="button" className="admin-status-button" onClick={() => {
            const saved = localStorage.getItem('catalog-column-template');
            if (!saved) { setTemplateMessage('Kayıtlı şablon yok.'); return; }
            try {
              const template: unknown = JSON.parse(saved);
              if (!Array.isArray(template) || template.length !== mappingPrompt.length || template.some((item, index) => item?.sheet !== mappingPrompt[index].sheet || !item?.columns)) throw new Error('Şablon bu sayfalara uymuyor.');
              setMappings(template);
              setTemplateMessage('Şablon yüklendi; değerleri kontrol edin.');
            } catch (cause) { setTemplateMessage(cause instanceof Error ? cause.message : 'Şablon okunamadı.'); }
          }}>Şablonu yükle</button>
          {templateMessage && <p role="status">{templateMessage}</p>}
        </div>}
      </form>
      {pending && <p role="status">Dosya yükleniyor ve analiz ediliyor…</p>}
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      {skippedSheets.length > 0 && <p role="status">İşlenmeyen sayfalar: {skippedSheets.join(', ')}.</p>}
      {batch && <p role="status">{batch.reused ? 'Bu dosya daha önce kaydedildi; mevcut taslaklar korunuyor.' : 'Excel satırları taslak olarak kaydedildi.'} <Link href={`${managementPath}${managementPath.includes('?') ? '&' : '?'}dosya=${encodeURIComponent(batch.id)}`}>Taslakları incele</Link></p>}
      {rows.length > 0 && <>
        <details><summary>Algılanan sütunlar</summary>{Array.from(new Map(rows.map((row) => [row.sheet, row])).values()).map((row) => <p key={row.sheet}>{row.sheet}: {fields.filter((field) => row.columns?.[field.key]).map((field) => `${field.label}: ${columnLabel(row.columns![field.key]!)}`).join(' · ')}</p>)}</details>
        <div className="catalog-preview-stats">
          <span><strong>{rows.length}</strong> SKU satırı</span>
          <span><strong>{rows.filter((row) => row.match).length}</strong> SKU eşleşmesi</span>
          <span><strong>{rows.filter((row) => row.identity?.matchType === 'exact').length}</strong> kesin eşleşme</span>
          <span><strong>{rows.filter((row) => !row.match && row.nameCandidateCount > 0).length}</strong> belirsiz eşleşme</span>
          <span><strong>{rows.filter((row) => !row.match && row.price && !row.issues.length).length}</strong> fiyatlı eşleşmeyen</span>
          <span><strong>{rows.filter((row) => row.price).length}</strong> fiyatlı satır</span>
          <span><strong>{rows.filter((row) => !row.price).length}</strong> fiyatı olmayan</span>
          <span><strong>{rows.filter((row) => row.issues.includes('Dosyada yinelenen SKU')).length}</strong> çakışan satır</span>
          <span><strong>{rows.filter((row) => !row.name).length}</strong> adı eksik</span>
          <span><strong>{rows.filter((row) => row.skuConflict).length}</strong> SKU çakışması (ad uyuşmuyor)</span>
          <span><strong>{rows.filter((row) => row.issues.some((issue) => issue.startsWith('Toplam fiyat bileşenleriyle'))).length}</strong> uyumsuz toplam</span>
          <span><strong>{rows.filter((row) => row.issues.length > 0).length}</strong> kontrol gerektiren</span>
        </div>
        <p>SKU eşleşmesi öneridir; farklı para birimleri dönüştürülmez. Fiyatlı eşleşmeyenler otomatik yeni ürün kararı değildir.</p>
        <label>Satırları filtrele <select value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(0); }}><option value="all">Tümü</option><option value="issues">Kontrol gerekenler</option><option value="missing">Fiyatı olmayanlar</option><option value="matched">SKU eşleşenler</option></select></label>
        <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Satır / SKU</th><th>Excel ürünü</th><th>Katalog eşleşmesi</th><th>Mevcut fiyat</th><th>Excel fiyatı</th><th>Durum / kaynak</th></tr></thead><tbody>
          {filtered.slice(page * pageSize, (page + 1) * pageSize).map((row) => <tr key={row.row}>
            <td>{row.sheet} · {row.excelRow ?? row.row}<br />{row.sku}{row.normalizedSku !== row.sku && <small> → {row.normalizedSku}</small>}</td><td>{row.name || 'Ad eksik'}<br /><small>{row.category} · {row.generalName}</small></td>
            <td>{row.match ? <>{row.match.productName}{row.match.variantName ? ` · ${row.match.variantName}` : ''}</> : <>SKU eşleşmesi yok{row.nameCandidateCount > 0 && <details><summary>{row.nameCandidateCount} isim önerisi</summary><ul>{row.nameCandidates.map((candidate) => <li key={`${candidate.productId}:${candidate.variantId ?? ''}`}>{candidate.productName}{candidate.variantName ? ` · ${candidate.variantName}` : ''} · {candidate.category ?? 'Kategorisiz'} · %{candidate.score} · {candidate.reason}</li>)}</ul>{row.nameCandidateCount > 5 && <small>İlk 5 öneri gösteriliyor.</small>}</details>}</>}</td>
            <td>{row.match?.currentPrice != null ? formatPrice(row.match.currentPrice, row.match.currency) : '—'}</td><td>{row.price ? formatPrice(Number(row.price), 'EUR') : '—'}</td>
            <td>{row.issues.length ? <ul>{row.issues.map((issue, index) => <li key={`${index}-${issue}`}><small>{issueContext(row, issue)}</small></li>)}</ul> : 'Kontrol edilebilir'}<details><summary>Kaynak sütunlar</summary><dl>{row.source.map((cell, index) => sourceHeadings[index] && <div key={index}><dt>{sourceHeadings[index]}</dt><dd>{cell.value === null ? '—' : String(cell.value)}{cell.formula ? ` · =${cell.formula}` : ''}</dd></div>)}</dl></details></td>
          </tr>)}
        </tbody></table></div>
        <div className="bulk-price-actions"><button type="button" className="admin-status-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button><span>{filtered.length ? page + 1 : 0} / {Math.ceil(filtered.length / pageSize)}</span><button type="button" className="admin-status-button" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>Sonraki</button></div>
      </>}
    </div>
  );
}
