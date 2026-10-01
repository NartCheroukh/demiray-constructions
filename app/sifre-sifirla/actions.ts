'use server';

import { createHash } from 'node:crypto';
import { hash } from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export async function resetPassword(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const parsed = z.object({ password: z.string().min(10).max(128).regex(/[A-Za-z]/).regex(/[0-9]/), confirmation: z.string() }).refine((data) => data.password === data.confirmation).safeParse({ password: formData.get('password'), confirmation: formData.get('confirmation') });
  if (!parsed.success) return { error: 'Şifreler eşleşmeli; şifre en az 10 karakter, harf ve rakam içermelidir.' };
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const record = await prisma.passwordResetToken.findFirst({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, userId: true } });
  if (!record) return { error: 'Bağlantı geçersiz veya süresi dolmuş. Yeni bir bağlantı isteyin.' };
  const passwordHash = await hash(parsed.data.password, 12);
  await prisma.$transaction(async (transaction) => {
    const claimed = await transaction.passwordResetToken.updateMany({ where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new Error('Bu bağlantı daha önce kullanılmış veya süresi dolmuş.');
    await transaction.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await transaction.passwordResetToken.updateMany({ where: { userId: record.userId, id: { not: record.id }, usedAt: null }, data: { usedAt: new Date() } });
  });
  return { success: true };
}
