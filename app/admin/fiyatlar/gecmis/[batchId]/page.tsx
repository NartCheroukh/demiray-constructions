import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';
import PriceBatchRollback from '@/components/admin/price-batch-rollback';

export default async function PriceBatchPage(props: { params: Promise<{ batchId: string }> }) {
  const params = await props.params;
  const admin = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const batchId = decodeURIComponent(params.batchId);
  const batch = await prisma.priceUpdateBatch.findUnique({ where: { batchId }, include: { history: { orderBy: { product: { name: 'asc' } }, include: { product: { select: { name: true, sku: true } }, actor: { select: { name: true, email: true } } } } } });
  if (!batch) notFound();
  return <div className="admin-dashboard">
    <header className="admin-page-heading"><div><p className="eyebrow"><span />FİYAT GEÇMİŞİ</p><h1>{batch.batchId}</h1><p>{batch.createdAt.toLocaleString('tr-TR')} · {batch.operation} · {batch.productCount} ürün · {batch.history[0]?.actor.name ?? batch.history[0]?.actor.email ?? 'Yönetici'}</p></div><Link className="admin-product-open" href="/admin/fiyatlar/gecmis">Tüm Geçmiş</Link></header>
    <section className="admin-panel">
      <div className="price-history-table-head"><span>ÜRÜN</span><span>FİYAT ALANI</span><span>ESKİ FİYAT</span><span>YENİ FİYAT</span><span>NOT</span></div>
      {batch.history.map((entry) => <div className="price-history-row" key={entry.id}>
        <span><strong>{entry.product.name}</strong><small>{entry.product.sku}{entry.variantId ? ` · varyant: ${entry.variantId}` : ''}</small></span>
        <span>{entry.field}</span>
        <span>{entry.oldEffectiveEurPrice ? formatPrice(entry.oldEffectiveEurPrice.toNumber(), 'EUR') : entry.oldPrice === null ? '—' : formatPrice(entry.oldPrice, entry.oldCurrency ?? 'TRY')}</span>
        <strong className="price-history-new">{entry.newEurPrice ? formatPrice(entry.newEurPrice.toNumber(), 'EUR') : entry.newPrice === null ? '—' : formatPrice(entry.newPrice)}</strong>
        <span>{entry.source ? `${entry.source}${entry.importId ? ` · ${entry.importId}` : ''}` : entry.reason ?? '—'}</span>
      </div>)}
      {batch.isRolledBack && <p className="admin-media-message is-success">Bu işlem geri alındı.</p>}
      {batch.field === 'eurSalePrice' ? <p className="muted-copy">EUR fiyat işlemleri için geri alma henüz kullanılamıyor.</p> : <PriceBatchRollback batchId={batch.batchId} allowed={admin.role === 'SUPER_ADMIN' && !batch.isRolledBack} />}
    </section>
  </div>;
}
