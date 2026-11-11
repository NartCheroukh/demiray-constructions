import { OrderStatus } from '@prisma/client';
import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';
import { updateOrderStatus } from './actions';

const statusLabels: Record<OrderStatus, string> = {
  BEKLIYOR: 'Bekliyor',
  ODEME_BEKLENIYOR: 'Ödeme Bekleniyor',
  ODENDI: 'Ödendi',
  HAZIRLANIYOR: 'Hazırlanıyor',
  KARGOYA_VERILDI: 'Kargoya Verildi',
  TESLIM_EDILDI: 'Teslim Edildi',
  IPTAL: 'İptal',
  IADE: 'İade',
};

export default async function AdminOrdersPage() {
  await requireAdmin();
  const [orders, orderCount] = await Promise.all([
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: { name: true, email: true } }, items: { select: { name: true, sku: true, quantity: true } }, proforma: { select: { id: true } } } }),
    prisma.order.count(),
  ]);

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />SİPARİŞ YÖNETİMİ</p><h1>Siparişler</h1></div>
        <span>{orderCount} kayıt · en fazla 100 listeleniyor</span>
      </header>
      <section className="admin-panel admin-order-management">
        <div className="admin-order-table-head"><span>SİPARİŞ</span><span>MÜŞTERİ</span><span>ÜRÜNLER</span><span>TUTAR</span><span>TARİH</span><span>DURUM</span></div>
        {orders.map((order) => (
          <article className="admin-managed-order" key={order.id}>
            <div><strong>#{order.orderNumber}</strong><small>{order.items.reduce((quantity, item) => quantity + item.quantity, 0)} adet</small></div>
            <div><strong>{order.user?.name ?? 'Misafir müşteri'}</strong><small>{order.user?.email ?? 'Üye girişi yok'}</small></div>
            <div className="admin-order-products">{order.items.map((item) => <span key={item.name}>{item.quantity} × {item.name}{item.sku ? ` · ${item.sku}` : ''}</span>)}</div>
            <strong className="admin-order-total">{formatPrice(order.total, order.currencyCode)}</strong>
            <time dateTime={order.createdAt.toISOString()}>{order.createdAt.toLocaleDateString('tr-TR')}</time>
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
        ))}
        {orders.length === 0 && <p className="admin-empty-state">Henüz sipariş kaydı yok. Yeni siparişler burada listelenecek.</p>}
      </section>
    </div>
  );
}