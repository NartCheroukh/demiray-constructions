'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

export async function toggleCustomerActive(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get('id') ?? '');
  const customer = await prisma.user.findFirst({ where: { id, role: 'CUSTOMER' }, select: { id: true, isActive: true } });
  if (!customer) throw new Error('Müşteri bulunamadı.');
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { isActive: !customer.isActive } }),
    prisma.auditLog.create({ data: { userId: admin.id, action: customer.isActive ? 'customer_deactivated' : 'customer_reactivated', entity: 'User', entityId: id, metadata: JSON.stringify({ role: 'CUSTOMER' }) } }),
  ]);
  revalidatePath('/admin/musteriler');
  revalidatePath(`/admin/musteriler/${id}`);
}
