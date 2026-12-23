import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCartScope } from '@/lib/cart';

export const metadata = { title: 'Sipariş talebi', robots: { index: false, follow: false } };

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await getCartScope(false);
  const order = await prisma.order.findFirst({ where: { id, userId, orderNumber: { startsWith: 'DT-' } }, select: { orderNumber: true } });
  if (!order) notFound();
  return <main className="customer-cart-page"><section className="customer-cart-empty">
    <h1>Sipariş talebiniz alındı</h1>
    <strong data-no-translate>{order.orderNumber}</strong>
    <p>Bu işlemde ödeme alınmadı. Sipariş numaranızı saklayın. Ekibimiz stok, teslimat ve ödeme için sizinle iletişime geçecek.</p>
    <Link href={userId ? '/hesabim/siparisler/' + id : '/urunler'} className="button-gold">{userId ? 'Siparişimi Gör' : 'Alışverişe Devam Et'}</Link>
  </section></main>;
}
