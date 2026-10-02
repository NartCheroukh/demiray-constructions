'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

export type OrderItem = { id: string; name: string; meta?: string; thumb?: string | null; badge?: string; inactive?: boolean };

export default function OrderList({ parentId, items, saveLabel, onSave }: {
  parentId: string;
  items: OrderItem[];
  saveLabel: string;
  onSave: (input: { parentId: string; ids: string[] }) => Promise<{ success: boolean }>;
}) {
  const router = useRouter();
  const [list, setList] = useState(items);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();

  function move(from: number, to: number) {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setList(next);
    setDirty(true);
    setMessage('');
  }

  function save() {
    if (!window.confirm('Yeni sıralama kaydedilsin ve mağazada yayınlansın mı?')) return;
    startTransition(async () => {
      try {
        await onSave({ parentId, ids: list.map((item) => item.id) });
        setDirty(false);
        setMessage('Sıralama kaydedildi.');
        router.refresh();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Sıralama kaydedilemedi.');
      }
    });
  }

  return (
    <div className="admin-order">
      <ol className="admin-order-list">
        {list.map((item, index) => (
          <li
            key={item.id}
            className={`admin-order-item${dragIndex === index ? ' is-dragging' : ''}${item.inactive ? ' is-inactive' : ''}`}
            draggable
            onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); setDragIndex(index); }}
            onDragOver={(event) => { event.preventDefault(); if (dragIndex !== null && dragIndex !== index) { move(dragIndex, index); setDragIndex(index); } }}
            onDrop={(event) => event.preventDefault()}
            onDragEnd={() => setDragIndex(null)}
          >
            <span className="admin-order-grip" aria-hidden="true"><GripVertical size={14} /></span>
            <span className="admin-order-number">{index + 1}</span>
            {item.thumb !== undefined && (item.thumb ? <img className="admin-order-thumb" src={item.thumb} alt="" width={40} height={40} draggable={false} /> : <span className="admin-order-thumb" />)}
            <span className="admin-order-name"><strong>{item.name}</strong>{item.meta && <small>{item.meta}</small>}</span>
            {item.badge && <span className={item.inactive ? 'admin-product-status' : 'admin-product-status is-active'}>{item.badge}</span>}
            <span className="admin-order-buttons">
              <button type="button" aria-label="Yukarı taşı" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={13} /></button>
              <button type="button" aria-label="Aşağı taşı" disabled={index === list.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={13} /></button>
            </span>
          </li>
        ))}
      </ol>
      <div className="admin-order-footer">
        <button className="admin-action-button" type="button" disabled={pending} onClick={save}>{pending ? 'Kaydediliyor...' : saveLabel}</button>
        {message && <span role="status">{message}</span>}
      </div>
    </div>
  );
}

