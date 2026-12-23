import Link from 'next/link';
import { CurrencyCode } from '@prisma/client';
import { statusLabels, snapshot } from '@/lib/order-labels';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';

const paidStatuses = ['ODENDI', 'HAZIRLANIYOR', 'KARGOYA_VERILDI', 'TESLIM_EDILDI'] as const;

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ currency?: string }> }) {
  const selected = (await searchParams).currency;
  const currencyCode = Object.values(CurrencyCode).find(code => code === selected) ?? 'EUR';
  const money = (value: number) => formatPrice(value, currencyCode);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const week = new Date(today);
  week.setDate(week.getDate() - 6);
  const [productCount, orderCount, customerCount, revenue, todayRevenue, monthRevenue, paidOrderCount, pendingOrderCount, quoteCount, stockProducts, weeklyOrders, latestOrders, latestQuotes] = await Promise.all([
    prisma.product.count({ where: { isActive: true } }),
    prisma.order.count(),
    prisma.user.count({ where: { role: 'CUSTOMER' } }),
    prisma.order.aggregate({
      where: { currencyCode, status: { in: [...paidStatuses] } },
      _sum: { total: true },
    }),
    prisma.order.aggregate({ where: { currencyCode, status: { in: [...paidStatuses] }, createdAt: { gte: today } }, _sum: { total: true } }),
    prisma.order.aggregate({ where: { currencyCode, status: { in: [...paidStatuses] }, createdAt: { gte: month } }, _sum: { total: true } }),
    prisma.order.count({ where: { currencyCode, status: { in: [...paidStatuses] } } }),
    prisma.order.count({ where: { status: { in: ['BEKLIYOR', 'ODEME_BEKLENIYOR'] } } }),
    prisma.quoteRequest.count({ where: { status: 'YENI' } }),
    prisma.product.findMany({ where: { isActive: true }, select: { id: true, name: true, slug: true, stockQuantity: true, lowStockThreshold: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: week }, currencyCode, status: { in: [...paidStatuses] } }, select: { total: true, createdAt: true } }),
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 6, include: { user: { select: { name: true, email: true } } } }),
    prisma.quoteRequest.findMany({ where: { status: 'YENI' }, orderBy: { createdAt: 'desc' }, take: 4, select: { id: true, name: true, surname: true, company: true, productName: true, requestedQty: true, createdAt: true } }),
  ]);
  const criticalStockProducts = stockProducts.filter((product) => product.stockQuantity <= product.lowStockThreshold);
  const dailySales = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(week);
    date.setDate(week.getDate() + index);
    const amount = weeklyOrders.filter((order) => order.createdAt.toDateString() === date.toDateString()).reduce((sum, order) => sum + order.total, 0);
    return { date, amount };
  });
  const maxDailySales = Math.max(...dailySales.map((day) => day.amount), 1);
  const metrics = [
    { label: 'Bugünkü Satış', value: money(todayRevenue._sum.total ?? 0) },
    { label: 'Bu Ay Satış', value: money(monthRevenue._sum.total ?? 0) },
    { label: 'Toplam Ciro', value: money(revenue._sum.total ?? 0) },
    { label: 'Aktif Ürün', value: productCount.toLocaleString('tr-TR') },
    { label: 'Toplam Sipariş', value: orderCount.toLocaleString('tr-TR') },
    { label: 'Bekleyen Sipariş', value: pendingOrderCount.toLocaleString('tr-TR') },
    { label: 'Toplam Müşteri', value: customerCount.toLocaleString('tr-TR') },
    { label: 'Ortalama Sipariş', value: money(paidOrderCount ? (revenue._sum.total ?? 0) / paidOrderCount : 0) },
    { label: 'Kritik Stok', value: criticalStockProducts.length.toLocaleString('tr-TR') },
    { label: 'Yeni Teklif', value: quoteCount.toLocaleString('tr-TR') },
  ];

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />DEMİRAYTEDARİK.COM</p><h1>Dashboard</h1></div>
        <span>{now.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
      </header>
      <nav className="order-search" aria-label="Satış para birimi">Satış tutarları
        {Object.values(CurrencyCode).map(code => <Link key={code} href={'/admin?currency=' + code} aria-current={currencyCode === code ? 'page' : undefined}>{currencyCode === code ? <strong>✓ {code}</strong> : code}</Link>)}
      </nav>
      <section className="admin-metrics" aria-label="İşletme özeti">
        {metrics.map((item) => (
          <article className="admin-metric" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </article>
        ))}
      </section>

      <div className="admin-dashboard-grid">
        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2>Günlük Satış</h2><p>Son 7 gün · ödenmiş siparişler</p></div><strong>{money(dailySales.reduce((sum, day) => sum + day.amount, 0))}</strong></header>
          {weeklyOrders.length ? (
            <div className="sales-chart" role="img" aria-label="Son yedi günlük satış grafiği">
              {dailySales.map((day) => (
                <div className="sales-chart-day" key={day.date.toISOString()}>
                  <span className="sales-chart-value">{day.amount ? money(day.amount) : '—'}</span>
                  <span className="sales-chart-track"><span style={{ height: `${Math.max(day.amount ? 5 : 0, day.amount / maxDailySales * 100)}%` }} /></span>
                  <span className="sales-chart-label">{day.date.toLocaleDateString('tr-TR', { weekday: 'short' })}</span>
                </div>
              ))}
            </div>
          ) : <p className="admin-empty-state">Bu dönemde tamamlanmış satış yok.</p>}
        </section>

        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2><Link href="/admin/siparisler">Son Siparişler →</Link></h2><p>En son oluşturulan kayıtlar</p></div></header>
          {latestOrders.length ? (
            <div className="admin-order-list">
              {latestOrders.map((order) => (
                <div className="admin-order-row" key={order.id}>
                  <div><strong>#{order.orderNumber}</strong><span>{snapshot(order.customerSnapshotJson).name ?? order.user?.name ?? order.user?.email ?? 'Misafir müşteri'}</span></div>
                  <div><strong>{formatPrice(order.total, order.currencyCode)}</strong><span>{statusLabels[order.status]}</span></div>
                </div>
              ))}
            </div>
          ) : <p className="admin-empty-state">Henüz sipariş kaydı yok.</p>}
        </section>
      </div>

      <div className="admin-dashboard-grid admin-dashboard-lower">
        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2>Kritik Stok</h2><p>Eşik değerine ulaşan ürünler</p></div></header>
          {criticalStockProducts.length ? criticalStockProducts.slice(0, 6).map((product) => (
            <div className="admin-stock-row" key={product.id}><span>{product.name}</span><strong>{product.stockQuantity} / {product.lowStockThreshold}</strong></div>
          )) : <p className="admin-empty-state">Kritik stokta ürün yok.</p>}
        </section>
        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2>Yeni Teklif Talepleri</h2><p>{quoteCount} yeni talep</p></div></header>
          {latestQuotes.length ? latestQuotes.map((quote) => (
            <div className="admin-stock-row" key={quote.id}><span>{quote.name} {quote.surname} · {quote.productName}</span><strong>{quote.requestedQty} adet</strong></div>
          )) : <p className="admin-empty-state">Yeni teklif talebi yok.</p>}
        </section>
      </div>
    </div>
  );
}
