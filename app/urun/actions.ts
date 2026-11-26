'use server';

import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const quoteRequestSchema = z.object({
  productName: z.string().trim().min(2).max(180),
  variantId: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(2).max(80),
  surname: z.string().trim().min(2).max(80),
  company: z.string().trim().max(160).optional(),
  phone: z.string().trim().min(10).max(24),
  email: z.string().trim().email().max(254),
  requestedQty: z.number().int().min(1).max(1000000),
  description: z.string().trim().max(1000).optional(),
});

export async function requestProductQuote(formData: FormData) {
  const phone = String(formData.get('phone') ?? '').replace(/[\s().-]/g, '');
  const parsed = quoteRequestSchema.safeParse({
    productName: formData.get('productName'),
    variantId: String(formData.get('variantId') ?? '').trim() || undefined,
    name: formData.get('name'),
    surname: formData.get('surname'),
    company: String(formData.get('company') ?? '').trim() || undefined,
    phone,
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    requestedQty: Number(formData.get('requestedQty') ?? 1),
    description: String(formData.get('description') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Bilgileri kontrol edin.' };
  if (!/^\+?[0-9]{10,15}$/.test(parsed.data.phone)) return { error: 'Geçerli bir telefon numarası girin.' };

  const product = await prisma.product.findFirst({ where: { name: parsed.data.productName, isActive: true }, select: { id: true, unit: true } });
  if (!product) return { error: 'Ürün bulunamadı.' };
  const variant = parsed.data.variantId ? await prisma.productVariant.findFirst({
    where: { id: parsed.data.variantId, productId: product.id, isActive: true },
    select: { name: true, sku: true },
  }) : null;
  if (parsed.data.variantId && !variant) return { error: 'Ürün seçeneği bulunamadı.' };
  const description = [
    ...(variant ? [`Seçilen varyant: ${variant.name}${variant.sku ? ` (${variant.sku})` : ''}`] : []),
    ...(product.unit !== 'adet' ? [`Talep miktarı birimi: ${product.unit}`] : []),
    ...(parsed.data.description ? [parsed.data.description] : []),
  ].join('\n') || undefined;

  const session = await getServerSession(authOptions);
  const userId = session?.user?.role === 'CUSTOMER' ? session.user.id : undefined;

  await prisma.quoteRequest.create({
    data: {
      userId,
      name: parsed.data.name,
      surname: parsed.data.surname,
      company: parsed.data.company,
      phone: parsed.data.phone,
      email: parsed.data.email,
      productName: parsed.data.productName,
      requestedQty: parsed.data.requestedQty,
      description,
    },
  });
  return { success: true };
}
