'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { getRollbackPreview, stepRollback } from '@/app/admin/urun-fiyat-yonetimi/actions';

export type RunItem = { runId: string; importId: string; at: string; counts: Record<string, number>; rolledBack: boolean };

export default function CatalogRunHistory({ runs }: { runs: RunItem[] }) {
  const [preview, setPreview] = useState<Record<string, { revert: number; skip: number; sample: string[] }>>({});
  const [message, setMessage] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const router = useRouter();

  async function show(runId: string) {
    setBusy(runId);
    const result = await getRollbackPreview(runId);
    if (result.ok) setPreview((current) => ({ ...current, [runId]: { revert: result.revert ?? 0, skip: result.skip ?? 0, sample: result.sample ?? [] } }));
    else setMessage((current) => ({ ...current, [runId]: result.message }));
    setBusy('');
  }

  async function rollback(runId: string, count: number) {
    if (!window.confirm(`${count} kayıt geri alınacak. Sonradan değiştirilmiş kayıtlar korunur. Onaylıyor musunuz?`)) return;
    setBusy(runId);
    let done = 0;
    try {
      let completed = false;
      for (let guard = 0; guard < 2000; guard += 1) {
        const step = await stepRollback(runId);
        if (!step.ok) throw new Error(step.message);
        done += step.done;
        setMessage((current) => ({ ...current, [runId]: `Bu oturumda ${done} / ${count} kayıt geri alındı (%${count ? Math.floor(done * 100 / count) : 0}).` }));
        if (step.remaining <= 0) { completed = true; break; }
      }
      if (!completed) throw new Error('Geri alma adım sınırına ulaştı.');
      setMessage((current) => ({ ...current, [runId]: `${done} kayıt geri alındı.` }));
    } catch (error) {
      setMessage((current) => ({ ...current, [runId]: `${error instanceof Error ? error.message : 'Bağlantı kesildi.'} Güncel durumu görmek ve devam etmek için geri alma önizlemesini yeniden açın.` }));
    } finally {
      setPreview((current) => { const next = { ...current }; delete next[runId]; return next; });
      setBusy('');
      router.refresh();
    }
  }

  if (!runs.length) return <p className="admin-empty-state">Henüz onaylanmış aktarım yok.</p>;
  return <>{runs.map((run) => <details key={run.runId}>
    <summary>{new Date(run.at).toLocaleString('tr-TR')} · {Object.entries(run.counts).map(([label, count]) => `${label}: ${count}`).join(', ')}{run.rolledBack ? ' · geri alındı' : ''}</summary>
    <p>İşlem kimliği: <code>{run.runId}</code> · <a className="admin-product-open" href={`/api/admin/catalog-report?run=${run.runId}`}>Sonuç raporu (CSV)</a></p>
    <button className="admin-status-button" type="button" disabled={Boolean(busy)} onClick={() => show(run.runId)}>Geri alma önizlemesi</button>
    {message[run.runId] && <p role="status">{message[run.runId]}</p>}
    {preview[run.runId] && <div>
      <p><strong>{preview[run.runId].revert}</strong> kayıt geri alınacak, <strong>{preview[run.runId].skip}</strong> kayıt sonradan değiştiği için korunacak.</p>
      <ul>{preview[run.runId].sample.map((line) => <li key={line}><small>{line}</small></li>)}</ul>
      <button className="admin-action-button" type="button" disabled={Boolean(busy) || preview[run.runId].revert === 0} onClick={() => rollback(run.runId, preview[run.runId].revert)}>Geri almayı onayla</button>
    </div>}
  </details>)}</>;
}
