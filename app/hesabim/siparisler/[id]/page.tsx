import { notFound } from 'next/navigation';
import { requireCustomer } from '@/lib/customer-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';

export default async function CustomerOrderDetail({ params }: { params: { id: string } }) {
  const user = await requireCustomer();
  const order = await prisma.order.findFirst({ where: { id: params.id, userId: user.id }, include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } }, payment: true, shipment: true } });
  if (!order) notFound();
  const deliveryAddress = parseAddressSnapshot(order.deliveryAddressJson);
  const billingAddress = parseAddressSnapshot(order.billingAddressJson);
  return <main className="customer-account-page"><header className="customer-account-heading"><p className="eyebrow"><span />SİPARİŞ DETAYI</p><h1>{order.orderNumber}</h1><p>{order.createdAt.toLocaleDateString('tr-TR')} · {order.status} · Ödeme: {order.payment?.status ?? 'Bekleniyor'}</p></header><section className="customer-account-section"><h2>Ürünler</h2>{order.items.map((item) => <div className="customer-order-row" key={item.id}><span>{item.name}<small>{item.sku ? <>SKU: <span data-no-translate>{item.sku}</span> · </> : null}{item.quantity} adet × {formatPrice(item.price, item.currencyCode)}</small></span><strong>{formatPrice(item.subtotal, item.currencyCode)}</strong></div>)}<dl className="order-totals"><div><dt>Ara Toplam</dt><dd>{formatPrice(order.subtotal, order.currencyCode)}</dd></div><div><dt>İndirim</dt><dd>-{formatPrice(order.discountAmount, order.currencyCode)}</dd></div><div><dt>KDV</dt><dd>{formatPrice(order.taxAmount, order.currencyCode)}</dd></div><div><dt>Kargo</dt><dd>{formatPrice(order.shippingAmount, order.currencyCode)}</dd></div><div><dt>Genel Toplam</dt><dd>{formatPrice(order.total, order.currencyCode)}</dd></div></dl></section><div className="order-address-grid"><OrderAddress title="Teslimat Adresi" address={deliveryAddress} /><OrderAddress title="Fatura Adresi" address={billingAddress} /></div><section className="customer-account-section"><h2>Sipariş Durumu</h2>{order.statusHistory.map((event) => <p className="order-history-item" key={event.id}>{event.createdAt.toLocaleString('tr-TR')} · {event.status}{event.note ? ` — ${event.note}` : ''}</p>)}</section></main>;
}

function parseAddressSnapshot(value: string | null): Record<string, string> | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return Object.fromEntries(Object.entries(parsed).filter(([, item]) => typeof item === 'string')) as Record<string, string>;
  } catch { return null; }
}

function OrderAddress({ title, address }: { title: string; address: Record<string, string> | null }) {
  return <section className="customer-account-section"><h2>{title}</h2>{address ? <p>{Object.values(address).join(' · ')}</p> : <p className="muted-copy">Bu sipariş için adres bilgisi kaydedilmemiş.</p>}</section>;
}
