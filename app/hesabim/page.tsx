import { statusLabels } from '@/lib/order-labels';
import Link from 'next/link';
import { ArrowRight, MapPin, Package, Star, FileText } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { requireCustomer } from '@/lib/customer-access';
import LocaleText from '@/components/store/locale-text';
import LocalizedPrice from '@/components/store/localized-price';

export default async function CustomerDashboardPage() {
  const sessionUser = await requireCustomer();
  const [user, orders, addressCount, favoriteCount, quoteCount] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: sessionUser.id }, select: { name: true } }),
    prisma.order.findMany({ where: { userId: sessionUser.id }, orderBy: { createdAt: 'desc' }, take: 3, select: { id: true, orderNumber: true, status: true, total: true, currencyCode: true, createdAt: true } }),
    prisma.address.count({ where: { userId: sessionUser.id } }),
    prisma.wishlistItem.count({ where: { wishlist: { userId: sessionUser.id } } }),
    prisma.quoteRequest.count({ where: { userId: sessionUser.id } }),
  ]);
  const firstName = user.name?.split(' ')[0] ?? 'Müşterimiz';

  return <div className="customer-account-page"><header className="customer-account-heading"><p className="eyebrow"><span /><LocaleText>HESABIM</LocaleText></p><h1><LocaleText>Hoş geldiniz,</LocaleText> {firstName}</h1><p><LocaleText>Sipariş ve hesap bilgilerinizi buradan takip edin.</LocaleText></p></header>
    <div className="customer-account-stats">
      <Link href="/hesabim/siparisler"><Package /><span><small><LocaleText>Siparişler</LocaleText></small><strong>{orders.length}</strong></span></Link>
      <Link href="/hesabim/adresler"><MapPin /><span><small><LocaleText>Adresler</LocaleText></small><strong>{addressCount}</strong></span></Link>
      <Link href="/hesabim/favoriler"><Star /><span><small><LocaleText>Favoriler</LocaleText></small><strong>{favoriteCount}</strong></span></Link>
      <Link href="/hesabim/teklifler"><FileText /><span><small><LocaleText>Teklifler</LocaleText></small><strong>{quoteCount}</strong></span></Link>
    </div>
    <section className="customer-account-section"><header><h2><LocaleText>Son Siparişler</LocaleText></h2><Link href="/hesabim/siparisler"><LocaleText>Tümünü Gör</LocaleText> <ArrowRight size={13} /></Link></header>
      {orders.length ? <div className="customer-order-list">{orders.map((order) => <Link className="customer-order-row" href={`/hesabim/siparisler/${order.id}`} key={order.id}><span><strong>{order.orderNumber}</strong><small>{order.createdAt.toLocaleDateString('tr-TR')} · <LocaleText>{statusLabels[order.status]}</LocaleText></small></span><strong><LocalizedPrice value={order.total} currency={order.currencyCode} /></strong><ArrowRight size={14} /></Link>)}</div> : <p className="customer-empty-state"><LocaleText>Henüz siparişiniz bulunmuyor.</LocaleText></p>}
    </section>
  </div>;
}
