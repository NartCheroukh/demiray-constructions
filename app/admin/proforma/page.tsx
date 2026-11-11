import Link from 'next/link';
import { formatPrice } from '@/lib/utils';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { getProformaDocument, orderCanHaveProforma } from '@/lib/proforma';
import { createOrderProformaAction } from './actions';

const emailStatusLabels: Record<string, string> = {
  PREVIEW: 'Önizlendi',
  SIMULATED: 'DEMO · Gönderilmedi',
  DISABLED: 'Gönderim kapalı',
  FAILED: 'Başarısız',
  SENT: 'Gönderildi',
};

export default async function AdminProformaPage() {
  await requireAdmin();
  const [proformas, orders, count] = await Promise.all([
    prisma.proforma.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { order: { select: { orderNumber: true } }, emailLogs: { select: { status: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    prisma.order.findMany({
      where: { status: { in: ['ODENDI', 'HAZIRLANIYOR', 'KARGOYA_VERILDI', 'TESLIM_EDILDI'] } },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: { user: { select: { name: true, email: true } }, proforma: { select: { id: true } } },
    }),
    prisma.proforma.count(),
  ]);
  const eligibleOrders = orders.filter(orderCanHaveProforma);
  const rows = await Promise.all(proformas.map(async (proforma) => ({
    ...proforma,
    document: await getProformaDocument(proforma.snapshotJson),
  })));

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />BELGE YÖNETİMİ</p><h1>Proforma Invoice</h1></div>
        <div className="proforma-heading-actions"><span>{count} kayıt · en fazla 100 listeleniyor</span><Link className="admin-action-button" href="/admin/proforma/yeni">Demo proforma oluştur</Link><Link className="admin-action-button" href="/admin/proforma/ayarlar">Proforma ayarları</Link></div>
      </header>

      <section className="admin-panel proforma-list-panel">
        <header className="admin-panel-heading"><div><h2>Proformalar</h2><p>Demo belgeler ve onaylı sipariş proformaları</p></div></header>
        <div className="proforma-table-wrap">
          <table className="proforma-table">
            <thead><tr><th>Proforma</th><th>Tür</th><th>Sipariş</th><th>Tarih</th><th>Toplam</th><th>E-posta</th><th>İşlem</th></tr></thead>
            <tbody>
              {rows.map((proforma) => (
                <tr key={proforma.id}>
                  <td><strong>{proforma.number}</strong></td>
                  <td><span className={proforma.kind === 'DEMO' ? 'proforma-kind is-demo' : 'proforma-kind'}>{proforma.kind === 'DEMO' ? 'MANUEL DEMO' : proforma.document.creationMode === 'AUTOMATIC' ? 'OTOMATİK SİPARİŞ' : 'MANUEL SİPARİŞ'}</span></td>
                  <td>{proforma.order?.orderNumber ?? '—'}</td>
                  <td>{proforma.createdAt.toLocaleDateString('tr-TR')}</td>
                  <td>{formatPrice(proforma.total, proforma.currencyCode)}</td>
                  <td>{emailStatusLabels[proforma.emailLogs[0]?.status ?? ''] ?? '—'}</td>
                  <td className="proforma-row-actions"><Link href={`/admin/proforma/${proforma.id}`}>Aç</Link><a href={`/api/admin/proformas/${proforma.id}/pdf?download=1`}>PDF indir</a></td>
                </tr>
              ))}
              {proformas.length === 0 && <tr><td colSpan={7}>Henüz proforma oluşturulmadı.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-panel proforma-list-panel">
        <header className="admin-panel-heading"><div><h2>Proforma bekleyen ödenmiş siparişler</h2><p>Ödenmiş siparişler için bir sipariş başına yalnızca bir proforma oluşturulur. Gerçek sipariş e-postaları kapalıdır.</p></div></header>
        <div className="proforma-order-list">
          {eligibleOrders.map((order) => (
            <article key={order.id}>
              <div><strong>{order.orderNumber}</strong><span>{order.user?.name ?? order.user?.email ?? 'Misafir müşteri'} · {order.createdAt.toLocaleDateString('tr-TR')}</span></div>
              <strong>{formatPrice(order.total, order.currencyCode)}</strong>
              {order.proforma ? <Link className="admin-action-button" href={`/admin/proforma/${order.proforma.id}`}>Mevcut proformayı aç</Link> : <form action={createOrderProformaAction}><input type="hidden" name="orderId" value={order.id} /><button className="admin-action-button" type="submit">Proforma oluştur</button></form>}
            </article>
          ))}
          {eligibleOrders.length === 0 && <p className="admin-empty-state">Proforma için uygun ödenmiş sipariş bulunamadı.</p>}
        </div>
      </section>
    </div>
  );
}
