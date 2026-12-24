'use server';

import { hash } from 'bcryptjs';
import { validPhone, validName } from '@/lib/store-input';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const registrationSchema = z.object({
  firstName: z.string().trim().refine(validName),
  lastName: z.string().trim().refine(validName),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(24),
  companyName: z.string().trim().max(160).optional(),
  password: z.string().min(10).max(128).regex(/[A-Za-z]/).regex(/[0-9]/),
  passwordConfirmation: z.string(),
  acceptedLegal: z.literal(true),
}).refine((values) => values.password === values.passwordConfirmation, {
  path: ['passwordConfirmation'],
});

export async function registerCustomer(formData: FormData) {
  const phone = String(formData.get('phone') ?? '').replace(/[\s().-]/g, '');
  const parsed = registrationSchema.safeParse({
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName'),
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    phone,
    companyName: String(formData.get('companyName') ?? '').trim() || undefined,
    password: formData.get('password'),
    passwordConfirmation: formData.get('passwordConfirmation'),
    acceptedLegal: formData.get('acceptedLegal') === 'on',
  });
  if (!parsed.success) return { error: 'Bilgileri kontrol edin. Şifre en az 10 karakter, harf ve rakam içermelidir.' };
  if (!validPhone(parsed.data.phone)) return { error: 'Geçerli bir telefon numarası girin.' };

  const email = parsed.data.email;
  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } });
  if (existing) return { error: 'Bu e-posta adresi zaten kayıtlı.' };

  try {
    const passwordHash = await hash(parsed.data.password, 12);
    await prisma.user.create({
      data: {
        name: `${parsed.data.firstName} ${parsed.data.lastName}`,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        email,
        phone: parsed.data.phone,
        companyName: parsed.data.companyName,
        passwordHash,
        role: 'CUSTOMER',
        acceptedLegalAt: new Date(),
      },
      select: { id: true },
    });
    return { success: true };
  } catch {
    return { error: 'Kayıt oluşturulamadı. Lütfen tekrar deneyin.' };
  }
}
