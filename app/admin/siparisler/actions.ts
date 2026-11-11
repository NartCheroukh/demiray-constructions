'use server';

import { revalidatePath } from 'next/cache';
import { OrderStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin-access';
import { createOrderProforma, orderCanHaveProforma } from '@/lib/proforma';

export async function updateOrderStatus(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({ id: z.string().min(1), status: z.nativeEnum(OrderStatus) }).safeParse({
    id: formData.get('id'),
    status: formData.get('status'),
  });
  if (!parsed.success) throw new Error('Sipariş durumu geçerli değil.');

  const order = await prisma.order.findUnique({ where: { id: parsed.data.id }, select: { id: true, status: true } });
  if (!order) throw new Error('Sipariş bulunamadı.');
  if (order.status === parsed.data.status) return;

  await prisma.$transaction([
    prisma.order.update({ where: { id: order.id }, data: { status: parsed.data.status } }),
    prisma.orderStatusHistory.create({ data: { orderId: order.id, status: parsed.data.status, note: 'Yönetim panelinden güncellendi.' } }),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'status_updated',
        entity: 'Order',
        entityId: order.id,
        metadata: JSON.stringify({ from: order.status, to: parsed.data.status }),
      },
    }),
  ]);
  revalidatePath('/admin/siparisler');
  revalidatePath('/admin');
  if (orderCanHaveProforma({ status: parsed.data.status })) {
    try {
      await createOrderProforma(order.id, admin.id, 'AUTOMATIC');
    } catch (error) {
      console.error(`Sipariş ${order.id} güncellendi ancak proforma oluşturulamadı.`, error);
      throw new Error('Sipariş durumu kaydedildi ancak proforma oluşturulamadı. Proforma yönetiminden yeniden deneyin.');
    }
    revalidatePath('/admin/proforma');
  }
}