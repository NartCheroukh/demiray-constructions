import { QuoteStatus } from '@prisma/client';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { updateQuote } from './actions';

const quoteStatusLabels: Record<QuoteStatus, string> = {
  YENI: 'Yeni',
  INCELENIYOR: 'İnceleniyor',
  TEKLIF_GONDERILDI: 'Teklif Gönderildi',
  ONAYLANDI: 'Onaylandı',
  REDDEDILDI: 'Reddedildi',
  TAMAMLANDI: 'Tamamlandı',
};

export default async function AdminQuotesPage() {
  await requireAdmin();
  const [quotes, count] = await Promise.all([
    prisma.quoteRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.quoteRequest.count(),
  ]);

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />B2B SATIŞ</p><h1>Teklif Talepleri</h1></div>
        <span>{count} kayıt · en fazla 100 listeleniyor</span>
      </header>
      <section className="admin-quote-list">
        {quotes.map((quote) => (
          <article className="admin-panel admin-quote-panel" key={quote.id}>
            <header className="admin-panel-heading">
              <div><h2>{quote.name} {quote.surname}{quote.company ? ` · ${quote.company}` : ''}</h2><p>{quote.email} · {quote.phone}</p></div>
              <time dateTime={quote.createdAt.toISOString()}>{quote.createdAt.toLocaleDateString('tr-TR')}</time>
            </header>
            <div className="admin-quote-product"><strong>{quote.productName}</strong>{!quote.id.startsWith('cart-') && <span>Miktar: {quote.requestedQty}</span>}</div>
            {quote.description && <p className="admin-quote-description">{quote.description}</p>}
            <form action={updateQuote} className="admin-quote-form">
              <input type="hidden" name="id" value={quote.id} />
              <label>Durum<select name="status" defaultValue={quote.status}>{Object.values(QuoteStatus).map((status) => <option key={status} value={status}>{quoteStatusLabels[status]}</option>)}</select></label>
              <label className="admin-quote-note">İç not<textarea name="internalNotes" defaultValue={quote.internalNotes ?? ''} rows={2} maxLength={5000} /></label>
              <button className="admin-action-button" type="submit">Talebi Güncelle</button>
            </form>
          </article>
        ))}
        {quotes.length === 0 && <p className="admin-empty-state">Henüz teklif talebi yok.</p>}
      </section>
    </div>
  );
}