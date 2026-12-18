'use client';

import { useEffect, useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

export type ManagedProduct = { id: string; name: string; sku: string; thumb: string | null; isActive: boolean };
export type CategoryOption = { id: string; name: string; children: Array<{ id: string; name: string }> };
type MoveResult = { ok: true; moved: number } | { ok: false; error: string };

export default function ProductOrderManager({ categoryId, items, mainId, mainName, subName, categoryOptions, onSaveOrder, onMove }: {
  categoryId: string;
  items: ManagedProduct[];
  mainId: string;
  mainName: string;
  subName: string;
  categoryOptions: CategoryOption[];
  onSaveOrder: (input: { parentId: string; ids: string[] }) => Promise<{ success: boolean }>;
  onMove: (input: { productIds: string[]; mainCategoryId: string; subcategoryId: string }) => Promise<MoveResult>;
}) {
  const router = useRouter();
  const [list, setList] = useState(items);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [targetMain, setTargetMain] = useState(mainId);
  const [targetSub, setTargetSub] = useState('');
  const [pending, startTransition] = useTransition();

  // Sunucudan yeni ürün listesi geldiğinde (taşıma, kayıt, başka yerde düzenleme) liste yeniden kurulur.
  useEffect(() => { setList(items); setSelected(new Set()); }, [items]);

  const subOptions = categoryOptions.find((option) => option.id === targetMain)?.children ?? [];
  const nameOf = (id: string) => list.find((item) => item.id === id)?.name ?? '';

  function move(from: number, to: number) {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setList(next);
    setMessage(null);
  }

  function toggle(id: string) {
    setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function openMove(ids: string[]) {
    setMoveIds(ids);
    setTargetMain(mainId);
    setTargetSub('');
    setMessage(null);
  }

  function saveOrder() {
    if (!window.confirm('Yeni sıralama kaydedilsin ve mağazada yayınlansın mı?')) return;
    startTransition(async () => {
      try {
        await onSaveOrder({ parentId: categoryId, ids: list.map((item) => item.id) });
        setMessage({ text: 'Sıralama kaydedildi.', error: false });
        router.refresh();
      } catch (error) {
        setMessage({ text: error instanceof Error ? error.message : 'Sıralama kaydedilemedi.', error: true });
      }
    });
  }

  function confirmMove() {
    if (!moveIds) return;
    const target = subOptions.find((option) => option.id === targetSub);
    if (!target) { setMessage({ text: 'Yeni alt kategori seçin.', error: true }); return; }
    const question = moveIds.length === 1
      ? `${nameOf(moveIds[0])} ürününü ${target.name} kategorisine taşımak istiyor musunuz?`
      : `Seçili ${moveIds.length} ürünü ${target.name} kategorisine taşımak istiyor musunuz?`;
    if (!window.confirm(question)) return;
    const ids = moveIds;
    startTransition(async () => {
      try {
        const result = await onMove({ productIds: ids, mainCategoryId: targetMain, subcategoryId: targetSub });
        if (!result.ok) { setMessage({ text: result.error, error: true }); return; }
        setList((current) => current.filter((item) => !ids.includes(item.id)));
        setSelected(new Set());
        setMoveIds(null);
        setMessage({ text: `${result.moved} ürün ${target.name} kategorisine taşındı.`, error: false });
        router.refresh();
      } catch {
        setMessage({ text: 'Ürün taşınamadı.', error: true });
      }
    });
  }

  const selectedIds = list.filter((item) => selected.has(item.id)).map((item) => item.id);

  return (
    <div className="admin-order">
      {selectedIds.length > 0 && (
        <div className="admin-order-bulk" role="region" aria-label="Toplu işlem">
          <strong>Seçili: {selectedIds.length} ürün</strong>
          <button className="admin-action-button" type="button" onClick={() => openMove(selectedIds)}>Kategoriye Taşı</button>
          <button className="admin-status-button" type="button" onClick={() => setSelected(new Set())}>Seçimi Temizle</button>
        </div>
      )}
      <ol className="admin-order-list">
        {list.map((item, index) => (
          <li
            key={item.id}
            className={`admin-order-item admin-product-order-item${dragIndex === index ? ' is-dragging' : ''}${item.isActive ? '' : ' is-inactive'}`}
            draggable
            onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); setDragIndex(index); }}
            onDragOver={(event) => { event.preventDefault(); if (dragIndex !== null && dragIndex !== index) { move(dragIndex, index); setDragIndex(index); } }}
            onDrop={(event) => event.preventDefault()}
            onDragEnd={() => setDragIndex(null)}
          >
            <input type="checkbox" aria-label={`${item.name} seç`} checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
            <span className="admin-order-grip" aria-hidden="true"><GripVertical size={14} /></span>
            <span className="admin-order-number">{index + 1}</span>
            {item.thumb ? <Image className="admin-order-thumb" src={item.thumb} alt="" width={40} height={40} draggable={false} /> : <span className="admin-order-thumb" />}
            <span className="admin-order-name">
              <strong>{item.name}</strong>
              <small>SKU: {item.sku}</small>
              <small>Kategori: {mainName}</small>
              <small>Alt Kategori: {subName}</small>
            </span>
            <span className={item.isActive ? 'admin-product-status is-active' : 'admin-product-status'}>{item.isActive ? 'Aktif' : 'Pasif'}</span>
            <span className="admin-product-order-actions">
              <Link className="admin-status-button" href={`/admin/urunler?q=${encodeURIComponent(item.sku)}`}>Düzenle</Link>
              <button className="admin-status-button" type="button" onClick={() => openMove([item.id])}>Kategori Değiştir</button>
            </span>
            <span className="admin-order-buttons">
              <button type="button" aria-label="Yukarı taşı" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={13} /></button>
              <button type="button" aria-label="Aşağı taşı" disabled={index === list.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={13} /></button>
            </span>
          </li>
        ))}
      </ol>
      <div className="admin-order-footer">
        <button className="admin-action-button" type="button" disabled={pending} onClick={saveOrder}>{pending ? 'İşleniyor...' : 'Sıralamayı Kaydet'}</button>
        {message && <span role="status" className={message.error ? 'admin-order-error' : undefined}>{message.text}</span>}
      </div>

      {moveIds && (
        <div className="admin-modal-backdrop" onClick={() => !pending && setMoveIds(null)}>
          <div className="admin-modal" role="dialog" aria-modal="true" aria-label="Kategori değiştir" onClick={(event) => event.stopPropagation()}>
            <header className="admin-panel-heading"><div><h2>Kategori Değiştir</h2></div></header>
            <dl className="admin-modal-summary">
              <dt>Ürün{moveIds.length > 1 ? 'ler' : ''}</dt>
              <dd>{moveIds.map(nameOf).join(', ')}</dd>
              <dt>Mevcut Konum</dt>
              <dd>{mainName} → {subName}</dd>
            </dl>
            <label>Yeni Ana Kategori
              <select value={targetMain} onChange={(event) => { setTargetMain(event.target.value); setTargetSub(''); }}>
                {categoryOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            <label>Yeni Alt Kategori
              <select value={targetSub} onChange={(event) => setTargetSub(event.target.value)}>
                <option value="">Alt kategori seçin</option>
                {subOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            {message?.error && <p className="admin-order-error" role="alert">{message.text}</p>}
            <div className="admin-modal-actions">
              <button className="admin-status-button" type="button" disabled={pending} onClick={() => setMoveIds(null)}>İptal</button>
              <button className="admin-action-button" type="button" disabled={pending} onClick={confirmMove}>{pending ? 'Taşınıyor...' : 'Bu Kategoriye Taşı'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
