import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';
import Link from 'next/link';
import { toggleCustomerActive } from './actions';

export default async function AdminCustomersPage() {
  await requireAdmin();
  const [customers, customerCount] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        companyName: true,
        isActive: true,
        createdAt: true,
        orders: { select: { total: true, createdAt: true, orderNumber: true }, orderBy: { createdAt: 'desc' } },
      },
    }),
    prisma.user.count({ where: { role: 'CUSTOMER' } }),
  ]);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [newToday, newThisMonth, returningCustomers] = await Promise.all([
    prisma.user.count({ where: { role: 'CUSTOMER', createdAt: { gte: todayStart } } }),
    prisma.user.count({ where: { role: 'CUSTOMER', createdAt: { gte: monthStart } } }),
    prisma.user.count({ where: { role: 'CUSTOMER', orders: { some: {} } } }),
  ]);

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />MÜŞTERİ İLİŞKİLERİ</p><h1>Müşteriler</h1></div>
        <span>{customerCount} kayıt · en fazla 100 listeleniyor</span>
      </header>
      <div className="customer-admin-metrics"><span><small>YENİ BUGÜN</small><strong>{newToday}</strong></span><span><small>BU AY</small><strong>{newThisMonth}</strong></span><span><small>TOPLAM</small><strong>{customerCount}</strong></span><span><small>SİPARİŞLİ MÜŞTERİ</small><strong>{returningCustomers}</strong></span></div>
      <section className="admin-panel admin-customer-list">
        <div className="admin-customer-table-head"><span>MÜŞTERİ / FİRMA</span><span>TELEFON</span><span>SİPARİŞ / SON SİPARİŞ</span><span>TOPLAM HARCAMA</span><span>KAYIT TARİHİ</span><span>DURUM / İŞLEM</span></div>
        {customers.map((customer) => {
          const totalSpend = customer.orders.reduce((sum, order) => sum + order.total, 0);
          return (
            <article className="admin-customer-row" key={customer.id}>
              <div><Link href={`/admin/musteriler/${customer.id}`}><strong>{customer.name ?? 'İsimsiz müşteri'}</strong></Link><small>{customer.email ?? 'E-posta yok'} · {customer.companyName ?? 'Bireysel'}</small></div>
              <span>{customer.phone ?? '—'}</span>
              <span>{customer.orders.length}<small>{customer.orders[0]?.orderNumber ?? 'Sipariş yok'}</small></span>
              <strong className="admin-customer-spend">{formatPrice(totalSpend)}</strong>
              <time dateTime={customer.createdAt.toISOString()}>{customer.createdAt.toLocaleDateString('tr-TR')}</time>
              <div><span className={customer.isActive ? 'admin-product-status is-active' : 'admin-product-status'}>{customer.isActive ? 'Aktif' : 'Pasif'}</span><form action={toggleCustomerActive}><input type="hidden" name="id" value={customer.id} /><button className="admin-status-button" type="submit">{customer.isActive ? 'Devre Dışı' : 'Etkinleştir'}</button></form></div>
            </article>
          );
        })}
        {customers.length === 0 && <p className="admin-empty-state">Henüz müşteri hesabı yok.</p>}
      </section>
    </div>
  );
}
