'use server';

import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export async function requestPasswordReset(formData: FormData) {
  const emailResult = z.string().trim().email().safeParse(formData.get('email'));
  if (!emailResult.success) return { error: 'Geçerli bir e-posta adresi girin.' };
  const deliveryUrl = process.env.EMAIL_DELIVERY_URL;
  const origin = process.env.NEXTAUTH_URL?.replace(/\/+$/, '');
  if (!deliveryUrl || !origin || (process.env.NODE_ENV === 'production' && !origin.startsWith('https://'))) {
    return { error: 'Şu anda şifre yenileme bağlantısı gönderilemiyor. Lütfen daha sonra tekrar deneyin.' };
  }

  const email = emailResult.data.toLowerCase();
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, role: 'CUSTOMER', isActive: true }, select: { id: true, email: true } });
  if (!user?.email) return { success: true };

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  const resetUrl = `${origin}/sifre-sifirla?token=${encodeURIComponent(token)}`;
  try {
    const response = await fetch(deliveryUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.EMAIL_DELIVERY_TOKEN ? { authorization: `Bearer ${process.env.EMAIL_DELIVERY_TOKEN}` } : {}) },
      body: JSON.stringify({ to: user.email, subject: 'DEMİRAY şifre yenileme', text: `Şifrenizi yenilemek için bu bağlantıyı bir saat içinde kullanın: ${resetUrl}` }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Email delivery failed');
  } catch {
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
    return { error: 'E-posta sağlayıcısına ulaşılamadı. Daha sonra tekrar deneyin.' };
  }
  return { success: true };
}
