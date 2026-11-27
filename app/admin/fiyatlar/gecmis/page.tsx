import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

const pageSize = 50;

export default async function PriceHistoryPage(props: { searchParams: Promise<{ sayfa?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);

  const requestedPage = Number(searchParams.sayfa ?? '1');
  const total = await prisma.priceUpdateBatch.count();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, pageCount)
    : 1;
  const batches = await prisma.priceUpdateBatch.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      history: {
        take: 1,
        select: { actor: { select: { name: true, email: true } } },
      },
    },
  });

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />FİYAT YÖNETİMİ</p><h1>Fiyat Geçmişi</h1></div>
        <Link className="admin-product-open" href="/admin/fiyatlar">Toplu Fiyat Güncelleme</Link>
      </header>
      <section className="admin-panel admin-audit-list" aria-label="Fiyat güncelleme geçmişi">
        <div className="admin-audit-table-head"><span>TARİH</span><span>İŞLEM</span><span>KULLANICI</span><span>AYRINTI</span></div>
        {batches.map((batch) => (
          <article className="admin-audit-row" key={batch.id}>
            <time dateTime={batch.createdAt.toISOString()}>{batch.createdAt.toLocaleString('tr-TR')}</time>
            <div><strong>{batch.operation}</strong><small>{batch.field} · {batch.productCount} ürün{batch.isRolledBack ? ' · Geri alındı' : ''}</small></div>
            <span>{batch.history[0]?.actor.name ?? batch.history[0]?.actor.email ?? 'Yönetici'}</span>
            <div><Link className="admin-product-open" href={`/admin/fiyatlar/gecmis/${encodeURIComponent(batch.batchId)}`}>İşlem ayrıntıları</Link>{batch.reason && <small>{batch.reason}</small>}</div>
          </article>
        ))}
        {!batches.length && <p className="admin-empty-state">Henüz fiyat güncelleme kaydı yok.</p>}
      </section>
      {pageCount > 1 && (
        <nav className="admin-order-tabs" aria-label="Fiyat geçmişi sayfaları">
          {page > 1 && <Link href={`/admin/fiyatlar/gecmis?sayfa=${page - 1}`}>Önceki</Link>}
          <span>Sayfa {page} / {pageCount}</span>
          {page < pageCount && <Link href={`/admin/fiyatlar/gecmis?sayfa=${page + 1}`}>Sonraki</Link>}
        </nav>
      )}
    </div>
  );
}
