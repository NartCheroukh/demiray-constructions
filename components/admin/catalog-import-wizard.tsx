'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  beginImportRun, completeImportRun, getImportPlan, stepImportRun, type ImportPlanResult,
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
  const [page, setPage] = useState(0);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ runId: string; counts: Record<string, number>; errors: string[] } | null>(null);
  const [activeRun, setActiveRun] = useState('');
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const locked = busy || pending;

  useEffect(() => {
    setActiveRun(sessionStorage.getItem(`catalog-run:${importId}`) ?? '');
  }, [importId]);

  const actionable = plan ? plan.counts.sku + plan.counts.sku_and_price + plan.counts.price : 0;
  const rows = useMemo(() => (plan?.rows ?? []).filter((row) => filter === 'all' || (filter === 'apply' && ['sku', 'sku_and_price', 'price'].includes(row.action)) || (filter === 'problems' && (row.action === 'review' || row.action === 'new' || Boolean(row.detail) || row.issues.length > 0)) || filter === row.action), [plan, filter]);

  function analyze() {
    setError(''); setReport(null); setPage(0);
    startTransition(async () => {
      const result = await getImportPlan(importId);
      if (result.ok) setPlan(result); else { setPlan(null); setError(result.message); }
    });
  }

  async function approve() {
    if (!plan || !actionable) return;
    if (!window.confirm(`${actionable} kayıtta değişiklik yapılacak: ${plan.counts.sku_and_price} SKU+fiyat, ${plan.counts.sku} yalnızca SKU, ${plan.counts.price} yalnızca fiyat. İnceleme gereken ${plan.counts.review} kayıt değiştirilmeyecek. Onaylıyor musunuz?`)) return;
    const replacing = plan.rows.filter((row) => (row.action === 'sku' || row.action === 'sku_and_price') && row.skuOld);
    if (replacing.length && !window.confirm(`${replacing.length} kaydın dolu SKU alanı değiştirilecek. Önizlemedeki eski ve yeni SKU değerlerini ayrıca onaylıyor musunuz?`)) return;
    setBusy(true); setError(''); setReport(null);
    try {
      const started = await beginImportRun(importId, plan.fingerprint, replacing.length > 0);
      if (!started.ok || !started.runId) throw new Error(started.message);
      setActiveRun(started.runId);
      sessionStorage.setItem(`catalog-run:${importId}`, started.runId);
      await execute(started.runId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem başlatılamadı.');
    } finally {
      setBusy(false); setProgress('');
    }
  }

  async function execute(runId: string) {
    try {
      let done = 0;
      let completed = false;
      for (let guard = 0; guard < 5000; guard += 1) {
        const step = await stepImportRun(runId);
        done += step.done;
        setProgress(`Bu oturumda ${done} işlem uygulandı…`);
        if (!step.ok) throw new Error(step.message);
        if (step.finished) { completed = true; break; }
      }
      if (!completed) throw new Error('İşlem adım sınırına ulaştı.');
      const finished = await completeImportRun(runId);
      if (!finished.ok || !finished.counts) throw new Error(finished.message);
      setReport({ runId, counts: finished.counts, errors: finished.errors ?? [] });
      setPlan(null);
      sessionStorage.removeItem(`catalog-run:${importId}`);
      setActiveRun('');
      router.refresh();
    } catch (cause) {
      setError(`${cause instanceof Error ? cause.message : 'Bağlantı kesildi.'} İşlem tamamlanmadı; aynı işlem kimliğiyle devam edebilirsiniz.`);
    }
  }

  async function resume() {
    if (!activeRun) return;
    setBusy(true); setError('');
    try { await execute(activeRun); }
    finally { setBusy(false); setProgress(''); }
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
    <header className="admin-panel-heading"><div><h2>Aktarım sihirbazı</h2><p>Dosya: <strong>{fileName}</strong>. Önce analiz edilir, siz onaylamadan hiçbir kayıt değişmez. SKU ve EUR fiyatı bağımsız uygulanır: fiyat eksik veya hatalı olsa bile güvenli SKU ataması yapılabilir. Çakışan veya doğrulanamayan satırlar işlem dışı kalır; TRY fiyatları korunur ve hiçbir para birimi dönüştürülmez.</p></div></header>
    <p>Eski Excel taslaklarında güncel doğrulama ve eşleştirmeyi kullanmak için orijinal dosyayı yeniden yükleyin. Eski taslaktaki elle yapılan değişiklikler yeni taslağa taşınmaz; yeni önizlemeyi tekrar inceleyin.</p>
    <button className="admin-action-button" type="button" disabled={locked} onClick={analyze}>1 · Analiz et ve önizle</button>
    {error && <p className="admin-form-error" role="alert">{error}</p>}
    {progress && <p role="status">{progress}</p>}
    {activeRun && <p>Yarım kalan işlem: <code>{activeRun}</code> <button type="button" className="admin-action-button" disabled={locked} onClick={resume}>İşleme devam et</button></p>}
    {summary}
    {plan && <>
      {Object.keys(plan.reasons).length > 0 && <details><summary>Uygulanmayacak satırların nedenleri</summary><ul>{Object.entries(plan.reasons).sort((a, b) => b[1] - a[1]).map(([reason, count]) => <li key={reason}>{reason}: {count}</li>)}</ul></details>}
      <p><a className="admin-product-open" href={`/api/admin/catalog-report?import=${importId}`}>Önizlemeyi / inceleme listesini CSV indir</a></p>
      <label>Göster <select value={filter} onChange={(event) => { setFilter(event.target.value as Filter); setPage(0); }}>
        <option value="all">Tümü</option><option value="apply">Uygulanacaklar</option><option value="problems">Hatalar ve çakışmalar</option><option value="review">İnceleme gerekenler</option><option value="unchanged">Değişmeyenler</option><option value="new">Güvenilir eşleşmesi bulunmayanlar</option>
      </select></label>
      <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Satır</th><th>Excel SKU / ad</th><th>Katalog kaydı</th><th>Eşleşme güveni</th><th>SKU (mevcut → yeni)</th><th>EUR (mevcut → yeni)</th><th>Bağımsız durumlar</th><th>Neden / çakışan kayıt</th></tr></thead><tbody>
        {rows.slice(page * PAGE, (page + 1) * PAGE).map((row) => <tr key={row.rowId}>
          <td>{row.rowNumber}</td><td>{row.sku}<br /><small>{row.name || 'Ad eksik'} · {row.category || 'Kategori yok'}</small></td><td>{row.target || '—'}</td>
          <td>{row.matchType === 'manual' ? 'Yönetici onayı' : row.matchScore !== null ? `%${row.matchScore} · ${row.matchType === 'fuzzy' ? 'Yazım farkı' : 'Tam'}` : '—'}<br /><small>{row.matchReasons}</small></td>
          <td>{row.skuOld || row.skuProposed ? `${row.skuOld || '—'} → ${row.skuProposed || '—'}` : '—'}</td><td>{row.eurNew || row.eurOld ? `${row.eurOld || '—'} → ${row.eurNew || '—'}` : '—'}</td>
          <td>SKU: {row.canApplySku ? 'Güncellenecek' : 'Atlanacak / aynı'}<br />EUR: {row.canApplyPrice ? 'Güncellenecek' : 'Atlanacak / aynı'}<br /><small>{LABELS[row.action]}</small></td>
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
