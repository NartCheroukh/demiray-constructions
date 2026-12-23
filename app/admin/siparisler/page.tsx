import { OrderStatus } from '@prisma/client';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';
import { updateOrderStatus } from './actions';

import { statusLabels, snapshot } from '@/lib/order-labels';

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : '';
  const match = { contains: q, mode: 'insensitive' as const };
  const where = q ? { OR: [
    { orderNumber: match }, { customerSnapshotJson: match }, { user: { email: match } }, { user: { name: match } },
    { items: { some: { OR: [{ sku: match }, { name: match }] } } },
  ] } : {};
  const orderCount = await prisma.order.count({ where });
  const pages = Math.max(1, Math.ceil(orderCount / 25));
  const page = Math.max(1, Math.min(pages, Math.floor(Number(params.page)) || 1));
  const href = (n: number) => '/admin/siparisler?' + new URLSearchParams({ q, page: String(n) });
  const orders = await prisma.order.findMany({
    where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 25, skip: (page - 1) * 25,
    include: { user: { select: { name: true, email: true, phone: true } }, items: true, proforma: { select: { id: true } } },
  });

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />SİPARİŞ YÖNETİMİ</p><h1>Siparişler</h1></div>
        <span>{orderCount} kayıt · Sayfa {page} / {pages}</span>
      </header>
      <form className="order-search" action="/admin/siparisler">
        <input type="search" name="q" aria-label="Sipariş ara" placeholder="Müşteri, telefon, sipariş no, ürün veya SKU" maxLength={100} defaultValue={q} />
        <button className="admin-action-button">Ara</button>
        {q && <Link href="/admin/siparisler">Temizle</Link>}
        {page > 1 && <Link href={href(page - 1)}>← Önceki</Link>}
        {page < pages && <Link href={href(page + 1)}>Sonraki →</Link>}
      </form>
      <section className="admin-panel admin-order-management">
        <div className="admin-order-table-head"><span>SİPARİŞ</span><span>MÜŞTERİ</span><span>ÜRÜNLER</span><span>TUTAR</span><span>TARİH</span><span>DURUM</span></div>
        {orders.map((order) => {
          const customer = snapshot(order.customerSnapshotJson);
          const address = snapshot(order.deliveryAddressJson);
          return (
          <article className="admin-managed-order" key={order.id}>
            <div><strong>#{order.orderNumber}</strong><small>{order.items.length} kalem</small></div>
            <div>
              <strong>{customer.name || order.user?.name || 'Misafir müşteri'}</strong>
              <small>{customer.email || order.user?.email}</small>
              <small>{customer.phone || order.user?.phone}</small>
              <small>{order.user ? 'Üye · ' + order.user.email : 'Misafir'}</small>
              <details><summary>Teslimat ve not</summary>
                <p>{Object.values(address).join(' · ') || 'Adres belirtilmedi'}</p>
                {order.notes && <p>{order.notes}</p>}
              </details>
            </div>
            <div className="admin-order-products">{order.items.map(item => <span key={item.id}>
              <strong>{[item.name, item.variantSnapshot, item.sku].filter(Boolean).join(' · ')}</strong><br />
              {item.quantity} {item.unitSnapshot ?? 'adet'} × {formatPrice(item.price, item.currencyCode)} = {formatPrice(item.subtotal, item.currencyCode)}
            </span>)}</div>
            <strong className="admin-order-total">{formatPrice(order.total, order.currencyCode)}</strong>
            <time dateTime={order.createdAt.toISOString()}>{order.createdAt.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</time>
            <form action={updateOrderStatus} className="admin-order-status-form">
              <input type="hidden" name="id" value={order.id} />
              <select aria-label={`${order.orderNumber} sipariş durumu`} name="status" defaultValue={order.status}>
                {Object.values(OrderStatus).map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
              </select>
              <button type="submit">Kaydet</button>
              {order.proforma
                ? <Link className="admin-action-button" href={`/admin/proforma/${order.proforma.id}`}>Proforma</Link>
                : <Link className="admin-action-button" href="/admin/proforma">Proforma oluştur</Link>}
            </form>
          </article>
        ); })}
        {orders.length === 0 && <p className="admin-empty-state">{q ? 'Aramanızla eşleşen sipariş yok.' : 'Henüz sipariş kaydı yok.'}</p>}
      </section>
    </div>
  );
}