'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  beginImportRun, completeImportRun, getActiveImportRun, getImportPlan, stepImportRun, type ImportPlanResult,
} from '@/app/admin/urun-fiyat-yonetimi/actions';

type Filter = 'all' | 'apply' | 'review' | 'problems' | 'unchanged' | 'new';
type Plan = Extract<ImportPlanResult, { ok: true }>;

const LABELS: Record<string, string> = {
  sku_and_price: 'SKU ata + EUR fiyatı yaz', sku: 'SKU ata', price: 'EUR fiyatı yaz', unchanged: 'Değişmeyecek', review: 'İnceleme gerekli', new: 'Güvenilir eşleşme bulunamadı',
};
const PAGE = 25;

export default function CatalogImportWizard({ importId, fileName }: { importId: string; fileName: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<'both' | 'sku' | 'price'>('both');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ runId: string; counts: Record<string, number>; errors: string[] } | null>(null);
  const [activeRun, setActiveRun] = useState('');
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const locked = busy || pending;

  useEffect(() => {
    let cancelled = false;
    getActiveImportRun(importId).then((result) => {
      if (cancelled) return;
      if (!result.ok) { setError(result.message); return; }
      if (result.run) {
        setActiveRun(result.run.runId);
        setProgress(`Veritabanında uygulanan: ${result.run.applied} / ${result.run.total} (%${result.run.total ? Math.floor(result.run.applied * 100 / result.run.total) : 0}).`);
      }
      setStatusLoaded(true);
    }).catch(() => { if (!cancelled) setError('İşlem durumu okunamadı; sayfayı yenileyin.'); });
    return () => { cancelled = true; };
  }, [importId]);

  const eligible = (row: Plan['rows'][number]) => row.action === 'sku_and_price' || (mode !== 'price' && row.action === 'sku') || (mode !== 'sku' && row.action === 'price');
  const selectedRows = plan?.rows.filter((row) => eligible(row) && selected.has(row.rowId)) ?? [];
  const actionable = selectedRows.length;
  const rows = useMemo(() => (plan?.rows ?? []).filter((row) =>
    (filter === 'all' || (filter === 'apply' && ['sku', 'sku_and_price', 'price'].includes(row.action)) || (filter === 'problems' && (row.action === 'review' || row.action === 'new' || Boolean(row.detail) || row.issues.length > 0)) || filter === row.action) &&
    (!query.trim() || [row.sku, row.name, row.target, row.category].some((value) => value.toLocaleLowerCase('tr-TR').includes(query.trim().toLocaleLowerCase('tr-TR')))),
  ), [plan, filter, query]);

  function analyze() {
    setError(''); setReport(null); setPage(0);
    startTransition(async () => {
      const result = await getImportPlan(importId);
      if (result.ok) { setPlan(result); setSelected(new Set(result.rows.filter((row) => row.canApplySku || row.canApplyPrice).map((row) => row.rowId))); } else { setPlan(null); setError(result.message); }
    });
  }

  async function approve() {
    if (!plan || !actionable) return;
    if (!window.confirm(`${actionable} kayıt seçilen işlemle (${mode === 'both' ? 'SKU ve fiyat' : mode === 'sku' ? 'yalnızca SKU' : 'yalnızca fiyat'}) güncellenecek. İnceleme gereken ${plan.counts.review} kayıt değiştirilmeyecek. Onaylıyor musunuz?`)) return;
    const replacing = mode === 'price' ? [] : selectedRows.filter((row) => (row.action === 'sku' || row.action === 'sku_and_price') && row.skuOld);
    if (replacing.length && !window.confirm(`${replacing.length} kaydın dolu SKU alanı değiştirilecek. Önizlemedeki eski ve yeni SKU değerlerini ayrıca onaylıyor musunuz?`)) return;
    setBusy(true); setError(''); setReport(null);
    try {
      const started = await beginImportRun(importId, plan.fingerprint, replacing.length > 0, mode, selectedRows.map((row) => row.rowId));
      if (!started.ok || !started.runId) throw new Error(started.message);
      setActiveRun(started.runId);
      await execute(started.runId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem başlatılamadı.');
      try {
        const status = await getActiveImportRun(importId);
        if (status.ok && status.run) {
          setActiveRun(status.run.runId);
          setProgress(`Veritabanında uygulanan: ${status.run.applied} / ${status.run.total} (%${status.run.total ? Math.floor(status.run.applied * 100 / status.run.total) : 0}).`);
        } else if (!status.ok) setError(status.message);
      } catch {
        setError('İşlemin durumu doğrulanamadı; yeni işlem başlatmadan önce sayfayı yenileyin.');
        setStatusLoaded(false);
      }
    } finally {
      setBusy(false);
    }
  }

  async function execute(runId: string) {
    try {
      let completed = false;
      for (let guard = 0; guard < 5000; guard += 1) {
        let step: Awaited<ReturnType<typeof stepImportRun>> | undefined;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try { step = await stepImportRun(runId); break; }
          catch (cause) {
            if (attempt === 2) throw cause;
            setProgress('Bağlantı kesildi; işlem durumu yeniden kontrol ediliyor…');
            await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 1000));
          }
        }
        if (!step) throw new Error('İşlem adımı doğrulanamadı.');
        if (!step.ok) throw new Error(step.message);
        const status = await getActiveImportRun(importId);
        if (!status.ok) throw new Error(status.message);
        if (status.run?.runId === runId) setProgress(`Veritabanında uygulanan: ${status.run.applied} / ${status.run.total} (%${status.run.total ? Math.floor(status.run.applied * 100 / status.run.total) : 0}).`);
        if (step.finished) { completed = true; break; }
      }
      if (!completed) throw new Error('İşlem adım sınırına ulaştı.');
      const finished = await completeImportRun(runId);
      if (!finished.ok || !finished.counts) throw new Error(finished.message);
      setReport({ runId, counts: finished.counts, errors: finished.errors ?? [] });
      setPlan(null);
      setActiveRun('');
      setProgress('');
      router.refresh();
    } catch (cause) {
      setError(`${cause instanceof Error ? cause.message : 'Bağlantı kesildi.'} İşlem tamamlanmadı; aynı işlem kimliğiyle devam edebilirsiniz.`);
    }
  }

  async function resume() {
    if (!activeRun) return;
    setBusy(true); setError('');
    try { await execute(activeRun); }
    finally { setBusy(false); }
  }

  const summary = plan && <div className="catalog-preview-stats">
    <span><strong>{plan.totalRows}</strong> Excel satırı</span>
    <span><strong>{plan.counts.sku_and_price}</strong> SKU + EUR fiyatı</span>
    <span><strong>{plan.counts.sku}</strong> yalnızca SKU</span>
    <span><strong>{plan.counts.price}</strong> yalnızca EUR fiyatı</span>
    <span><strong>{plan.counts.unchanged}</strong> değişmeyen</span>
    <span><strong>{plan.counts.review}</strong> inceleme gereken</span>
    <span><strong>{plan.counts.new}</strong> güvenilir eşleşmesi bulunmayan</span>
    <span><strong>{plan.rows.filter((row) => row.action === 'sku' && row.detail).length}</strong> SKU uygulanabilir, fiyat hatalı</span>
  </div>;

  return <section className="admin-panel">
    <header className="admin-panel-heading"><div><h2>Aktarım sihirbazı</h2><p>Dosya: <strong>{fileName}</strong>. Önce analiz edilir, siz onaylamadan hiçbir kayıt değişmez. Birlikte seçilen SKU ve EUR fiyatı tek işlemde uygulanır; fiyat eksik veya hatalıysa güvenli SKU ayrıca atanabilir. Çakışan veya doğrulanamayan satırlar işlem dışı kalır; TRY fiyatları korunur ve hiçbir para birimi dönüştürülmez.</p></div></header>
    <p>Eski Excel taslaklarında güncel doğrulama ve eşleştirmeyi kullanmak için orijinal dosyayı yeniden yükleyin. Eski taslaktaki elle yapılan değişiklikler yeni taslağa taşınmaz; yeni önizlemeyi tekrar inceleyin.</p>
    <button className="admin-action-button" type="button" disabled={locked || !statusLoaded} onClick={analyze}>1 · Analiz et ve önizle</button>
    {error && <p className="admin-form-error" role="alert">{error}</p>}
    {progress && <p role="status">{progress}</p>}
    {activeRun && <p>Yarım kalan işlem: <code>{activeRun}</code> <button type="button" className="admin-action-button" disabled={locked} onClick={resume}>İşleme devam et</button></p>}
    {summary}
    {plan && <>
      {Object.keys(plan.reasons).length > 0 && <details><summary>Uygulanmayacak satırların nedenleri</summary><ul>{Object.entries(plan.reasons).sort((a, b) => b[1] - a[1]).map(([reason, count]) => <li key={reason}>{reason}: {count}</li>)}</ul></details>}
      <p><a className="admin-product-open" href={`/api/admin/catalog-report?import=${importId}`}>Önizlemeyi / inceleme listesini CSV indir</a></p>
      <label>Güncellenecek alanlar <select value={mode} disabled={locked || Boolean(activeRun)} onChange={(event) => setMode(event.target.value as typeof mode)}><option value="both">SKU ve EUR fiyatı</option><option value="sku">Yalnızca SKU</option><option value="price">Yalnızca EUR fiyatı</option></select></label>
      <div className="bulk-price-actions"><button type="button" className="admin-status-button" disabled={locked} onClick={() => setSelected(new Set(plan.rows.filter(eligible).map((row) => row.rowId)))}>Uygulanabilirlerin tümünü seç</button><button type="button" className="admin-status-button" disabled={locked} onClick={() => setSelected(new Set())}>Seçimi temizle</button><span>{actionable} satır seçili</span></div>
      <label>Göster <select value={filter} onChange={(event) => { setFilter(event.target.value as Filter); setPage(0); }}>
        <option value="all">Tümü</option><option value="apply">Uygulanacaklar</option><option value="problems">Hatalar ve çakışmalar</option><option value="review">İnceleme gerekenler</option><option value="unchanged">Değişmeyenler</option><option value="new">Güvenilir eşleşmesi bulunmayanlar</option>
      </select></label>
      <label>Ara <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="SKU, ürün veya kategori" /></label>
      <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Seç</th><th>Satır</th><th>Excel SKU / ad</th><th>Katalog kaydı</th><th>Eşleşme güveni</th><th>Marka (mevcut → yeni)</th><th>SKU (mevcut → yeni)</th><th>EUR (mevcut → yeni)</th><th>Bağımsız durumlar</th><th>Neden / çakışan kayıt</th></tr></thead><tbody>
        {rows.slice(page * PAGE, (page + 1) * PAGE).map((row) => <tr key={row.rowId}>
          <td><input type="checkbox" aria-label={`${row.sku || row.name} satırını seç`} disabled={locked || !eligible(row)} checked={eligible(row) && selected.has(row.rowId)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(row.rowId); else next.delete(row.rowId); return next; })} /></td>
          <td>{row.sheet && <>{row.sheet}<br /></>}{row.excelRow}</td><td>{row.sku}<br /><small>{row.name || 'Ad eksik'} · {row.category || 'Kategori yok'}</small></td><td>{row.target || '—'}</td>
          <td>{row.matchType === 'manual' ? 'Yönetici onayı' : row.matchScore !== null ? `%${row.matchScore} · ${row.matchType === 'fuzzy' ? 'Yazım farkı' : 'Tam'}` : '—'}<br /><small>{row.matchReasons}</small></td>
          <td>{row.brandOld || row.brandNew ? `${row.brandOld || '—'} → ${row.brandNew || '—'}` : '—'}</td>
          <td>{row.skuOld || row.skuProposed ? `${row.skuOld || '—'} → ${row.skuProposed || '—'}` : '—'}</td><td>{row.eurNew || row.eurOld ? `${row.eurOld || '—'} → ${row.eurNew || '—'}` : '—'}</td>
          <td>SKU: {selected.has(row.rowId) && mode !== 'price' && row.canApplySku ? 'Güncellenecek' : 'Atlanacak / aynı'}<br />EUR: {selected.has(row.rowId) && mode !== 'sku' && row.canApplyPrice ? 'Güncellenecek' : 'Atlanacak / aynı'}<br /><small>{LABELS[row.action]}</small></td>
          <td>{row.reason}{row.detail && <><br /><small>{row.detail}</small></>}{row.issues.length > 0 && <ul>{row.issues.map((issue, index) => <li key={`${index}-${issue}`}><small>{issue}</small></li>)}</ul>}{row.conflicts.length > 0 && <ul>{row.conflicts.map((item) => <li key={item}><small>{item}</small></li>)}</ul>}<br /><Link className="admin-product-open" href={`/admin/urun-fiyat-yonetimi/kayit/${encodeURIComponent(row.rowId)}`}>Eşleşmeyi incele / değiştir</Link></td>
        </tr>)}
      </tbody></table></div>
      <div className="bulk-price-actions"><button type="button" className="admin-status-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</button><span>{rows.length ? page + 1 : 0} / {Math.ceil(rows.length / PAGE)}</span><button type="button" className="admin-status-button" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage(page + 1)}>Sonraki</button></div>
      <button className="admin-action-button" type="button" disabled={locked || Boolean(activeRun) || actionable === 0} onClick={approve}>2 · Onayla ve uygula ({actionable} kayıt)</button>
    </>}
    {report && <div role="status">
      <h3>Sonuç raporu</h3>
      <ul>{Object.entries(report.counts).map(([label, count]) => <li key={label}>{label}: {count}</li>)}</ul>
      {report.errors.length > 0 && <p className="admin-form-error" role="alert">Adım hataları: {report.errors.join(' | ')}</p>}
      <p>İşlem kimliği: <code>{report.runId}</code> · <a className="admin-product-open" href={`/api/admin/catalog-report?run=${report.runId}`}>Sonuç raporunu CSV indir</a></p>
    </div>}
  </section>;
}
