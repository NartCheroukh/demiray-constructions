'use server';

import { randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { validPhone, validName } from '@/lib/store-input';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCartScope } from '@/lib/cart';
import { checkout } from '@/lib/checkout';

const schema = z.object({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().trim().min(3).max(160).refine(v => v.split(/\s+/).every(validName) && v.includes(' ')),
  phone: z.string().max(24).transform(v => v.replace(/[\s().-]/g, '')).refine(validPhone),
  email: z.string().trim().email().max(254).toLowerCase(),
  address: z.string().trim().min(10).max(600),
  notes: z.string().trim().max(500).optional(),
});

export async function placeOrder(_: string, form: FormData) {
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) return 'Adınızı, e-postanızı, telefonunuzu ve açık adresinizi kontrol edin.';
  const { digest, address, notes, ...customer } = input.data;
  const { userId, sessionId } = await getCartScope(false);
  const stale = 'Sepet, fiyat veya stok değişti. Sayfayı yenileyip ürünleri kontrol edin.';
  if (!userId && !sessionId) return stale;
  let id: string | null;
  try {
    id = await prisma.$transaction(async tx => {
      const cart = await tx.cart.findFirst({
        where: userId ? { userId } : { sessionId, userId: null },
        include: { items: { orderBy: { id: 'asc' }, include: {
          variant: true, product: { include: { _count: { select: { variants: { where: { isActive: true } } } } } },
        } } },
      });
      const details = checkout(cart);
      if (!cart || !details || details.digest !== digest) return null;
      if (userId && !await tx.user.findFirst({ where: { id: userId, role: 'CUSTOMER', isActive: true }, select: { id: true } })) return null;
      // Consume only the reviewed rows. Concurrent submissions must not create two orders.
      const removed = await tx.cartItem.deleteMany({ where: { cartId: cart.id, id: { in: cart.items.map(i => i.id) } } });
      if (removed.count !== details.items.length) throw new Error('Cart conflict');
      const order = await tx.order.create({
        data: {
          orderNumber: 'DT-' + randomBytes(7).toString('hex').toUpperCase(),
          userId, status: 'ODEME_BEKLENIYOR', currencyCode: 'EUR',
          subtotal: details.total, total: details.total, notes: notes || null,
          customerSnapshotJson: JSON.stringify(customer),
          deliveryAddressJson: JSON.stringify({ addressLine1: address }),
          items: { create: details.items },
          statusHistory: { create: { status: 'ODEME_BEKLENIYOR', note: 'Sipariş talebi alındı. Ödeme alınmadı.' } },
        }, select: { id: true },
      });
      return order.id;
    }, { isolationLevel: 'Serializable' });
  } catch {
    return 'Sipariş doğrulanamadı. Tekrar göndermeden önce sepetinizi ve siparişlerinizi kontrol edin.';
  }
  if (!id) return stale;
  revalidatePath('/sepet');
  revalidatePath('/admin/siparisler');
  revalidatePath('/hesabim/siparisler');
  redirect('/sepet/onay/' + id);
}
