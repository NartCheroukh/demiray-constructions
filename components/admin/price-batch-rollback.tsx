'use client';

import { useState, useTransition } from 'react';
import { previewPriceBatchRollback, rollbackPriceBatch } from '@/app/admin/fiyatlar/actions';
import { formatPrice } from '@/lib/utils';

type RollbackPreview = { id: string; name: string; sku: string; currentPrice: number | null; restorePrice: number | null };

export default function PriceBatchRollback({ batchId, allowed }: { batchId: string; allowed: boolean }) {
  const [items, setItems] = useState<RollbackPreview[]>([]);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  if (!allowed) return <p className="muted-copy">Geri alma yalnızca SUPER_ADMIN rolüyle kullanılabilir.</p>;
  function preview() { startTransition(async () => { const result = await previewPriceBatchRollback(batchId); if ('error' in result) setMessage(result.error ?? 'Önizleme oluşturulamadı.'); else { setItems(result.items); setConflicts(result.conflicts); setMessage(''); } }); }
  function apply() { if (conflicts.length || !window.confirm(`${items.length} fiyat özgün değerine döndürülecek. Devam edilsin mi?`)) return; startTransition(async () => { try { const result = await rollbackPriceBatch(batchId); setItems([]); setMessage(`Geri alma tamamlandı: ${result.batchId}`); } catch (error) { setMessage(error instanceof Error ? error.message : 'Geri alma başarısız.'); } }); }
  return <div className="price-rollback"><button className="admin-status-button" type="button" disabled={pending} onClick={preview}>Geri Alma Önizlemesi</button>{message && <p className="admin-form-error" role="status">{message}</p>}{conflicts.length > 0 && <p className="admin-form-error">Sonradan değiştirilmiş fiyatlar: {conflicts.join(', ')}</p>}{items.length > 0 && <><div className="rollback-preview-list">{items.slice(0, 100).map((item) => <p key={item.id}>{item.name}<span>{item.currentPrice === null ? '—' : formatPrice(item.currentPrice)} → {item.restorePrice === null ? '—' : formatPrice(item.restorePrice)}</span></p>)}</div><button className="admin-action-button" type="button" disabled={pending || conflicts.length > 0} onClick={apply}>Fiyatları Geri Al</button></>}</div>;
}
