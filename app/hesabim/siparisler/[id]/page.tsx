import { statusLabels } from '@/lib/order-labels';
import { notFound } from 'next/navigation';
import { requireCustomer } from '@/lib/customer-access';
import { prisma } from '@/lib/prisma';
import LocaleText from '@/components/store/locale-text';
import LocalizedPrice from '@/components/store/localized-price';

export default async function CustomerOrderDetail(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await requireCustomer();
  const order = await prisma.order.findFirst({ where: { id: params.id, userId: user.id }, include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } }, payment: true, shipment: true, proforma: { select: { id: true, number: true } } } });
  if (!order) notFound();
  const deliveryAddress = parseAddressSnapshot(order.deliveryAddressJson);
  const billingAddress = parseAddressSnapshot(order.billingAddressJson);
  return <main className="customer-account-page"><header className="customer-account-heading"><p className="eyebrow"><span /><LocaleText>SİPARİŞ DETAYI</LocaleText></p><h1>{order.orderNumber}</h1><p>{order.createdAt.toLocaleDateString('tr-TR')} · <LocaleText>{statusLabels[order.status]}</LocaleText> · <LocaleText>Ödeme:</LocaleText> <LocaleText>{order.payment?.status ?? (order.status === 'ODENDI' ? 'Ödendi' : order.status === 'ODEME_BEKLENIYOR' ? 'Bekleniyor' : 'Bilgi yok')}</LocaleText></p></header><section className="customer-account-section"><h2><LocaleText>Ürünler</LocaleText></h2>{order.items.map((item) => <div className="customer-order-row" key={item.id}><span><LocaleText>{item.name}</LocaleText>{item.variantSnapshot && <span> · <LocaleText>{item.variantSnapshot}</LocaleText></span>}<small>{item.sku ? <>SKU: <span data-no-translate>{item.sku}</span> · </> : null}{item.quantity} <LocaleText>{item.unitSnapshot ?? 'adet'}</LocaleText> × <LocalizedPrice value={item.price} currency={item.currencyCode} /></small></span><strong><LocalizedPrice value={item.subtotal} currency={item.currencyCode} /></strong></div>)}<dl className="order-totals"><div><dt><LocaleText>Ara Toplam</LocaleText></dt><dd><LocalizedPrice value={order.subtotal} currency={order.currencyCode} /></dd></div><div><dt><LocaleText>İndirim</LocaleText></dt><dd>-<LocalizedPrice value={order.discountAmount} currency={order.currencyCode} /></dd></div><div><dt><LocaleText>KDV</LocaleText></dt><dd><LocalizedPrice value={order.taxAmount} currency={order.currencyCode} /></dd></div><div><dt><LocaleText>Kargo</LocaleText></dt><dd><LocalizedPrice value={order.shippingAmount} currency={order.currencyCode} /></dd></div><div><dt><LocaleText>Genel Toplam</LocaleText></dt><dd><LocalizedPrice value={order.total} currency={order.currencyCode} /></dd></div></dl></section>{order.proforma && <section className="customer-account-section"><h2><LocaleText>Proforma Invoice</LocaleText></h2><p>{order.proforma.number} · <LocaleText>Bu belge resmî vergi faturası değildir.</LocaleText></p><div className="proforma-heading-actions"><a className="admin-action-button" href={`/api/hesabim/proformas/${order.proforma.id}/pdf`}><LocaleText>PDF önizle</LocaleText></a><a className="admin-action-button" href={`/api/hesabim/proformas/${order.proforma.id}/pdf?download=1`}><LocaleText>PDF indir</LocaleText></a></div></section>}<div className="order-address-grid"><OrderAddress title="Teslimat Adresi" address={deliveryAddress} /><OrderAddress title="Fatura Adresi" address={billingAddress} /></div><section className="customer-account-section"><h2><LocaleText>Sipariş Durumu</LocaleText></h2>{order.statusHistory.map((event) => <p className="order-history-item" key={event.id}>{event.createdAt.toLocaleString('tr-TR')} · <LocaleText>{statusLabels[event.status]}</LocaleText>{event.note ? ` — ${event.note}` : ''}</p>)}</section></main>;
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
  return <section className="customer-account-section"><h2><LocaleText>{title}</LocaleText></h2>{address ? <p>{Object.values(address).join(' · ')}</p> : <p className="muted-copy"><LocaleText>Bu sipariş için adres bilgisi kaydedilmemiş.</LocaleText></p>}</section>;
}
