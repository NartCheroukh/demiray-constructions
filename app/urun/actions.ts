'use server';

import { createHash } from 'node:crypto';
import { getCartForCurrentVisitor } from '@/lib/cart';
import { sizeRule } from '@/lib/workwear';
import { cartQuote } from '@/lib/cart-quote';
import { getServerSession } from 'next-auth';
import { validPhone, validName } from '@/lib/store-input';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { cableQuoteSnapshot, validateCableQuoteSelection } from '@/lib/cable-options';

const quoteRequestSchema = z.object({
  productName: z.string().trim().min(2).max(180),
  productId: z.string().trim().min(1).max(100),
  variantId: z.string().trim().min(1).max(100).optional(),
  cableOptionCode: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().refine(validName),
  surname: z.string().trim().refine(validName),
  company: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(24),
  email: z.string().trim().email().max(254),
  requestedQty: z.number().int().min(1).max(1000000),
  description: z.string().trim().max(1000).optional(),
});

export async function requestProductQuote(formData: FormData) {
  const phone = String(formData.get('phone') ?? '').replace(/[\s().-]/g, '');
  const parsed = quoteRequestSchema.safeParse({
    productName: formData.get('productName'),
    productId: formData.get('productId'),
    variantId: String(formData.get('variantId') ?? '').trim() || undefined,
    cableOptionCode: String(formData.get('cableOptionCode') ?? '').trim() || undefined,
    name: formData.get('name'),
    surname: formData.get('surname'),
    company: String(formData.get('company') ?? '').trim() || undefined,
    phone,
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    requestedQty: Number(formData.get('requestedQty') ?? 1),
    description: String(formData.get('description') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Bilgileri kontrol edin.' };
  if (!validPhone(parsed.data.phone)) return { error: 'Geçerli bir telefon numarası girin.' };

  const product = await prisma.product.findFirst({
    where: { id: parsed.data.productId, name: parsed.data.productName, isActive: true, sku: { not: { startsWith: 'DEV-' } } },
    select: { id: true, unit: true, sku: true, _count: { select: { variants: { where: { isActive: true } } } } },
  });
  if (!product) return { error: 'Ürün bulunamadı.' };
  if (sizeRule(product.sku)) return { error: 'Bedenleri seçip sepet üzerinden teklif isteyin.' };
  const cableOption = validateCableQuoteSelection(product.sku, parsed.data.cableOptionCode, parsed.data.variantId);
  if (cableOption === undefined) return { error: 'Ürün seçeneği bulunamadı.' };
  const variant = parsed.data.variantId ? await prisma.productVariant.findFirst({
    where: { id: parsed.data.variantId, productId: product.id, isActive: true },
    select: { name: true, sku: true },
  }) : null;
  if (!cableOption && (parsed.data.variantId || product._count.variants) && !variant) return { error: 'Ürün seçeneği bulunamadı.' };
  const description = [
    ...(cableOption ? cableQuoteSnapshot(cableOption) : ['SKU: ' + (variant?.sku || product.sku)]),
    ...(variant ? [`Seçilen varyant: ${variant.name}${variant.sku ? ` (${variant.sku})` : ''}`] : []),
    ...(!cableOption && product.unit !== 'adet' ? [`Talep miktarı birimi: ${product.unit}`] : []),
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

export async function requestCartQuote(formData: FormData) {
  const parsed = quoteRequestSchema.omit({ productName: true, productId: true, variantId: true, cableOptionCode: true, requestedQty: true }).extend({
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).safeParse({
    name: formData.get('name'), surname: formData.get('surname'),
    phone: String(formData.get('phone') ?? '').replace(/[\s().-]/g, ''),
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    company: String(formData.get('company') ?? '').trim() || undefined,
    description: String(formData.get('description') ?? '').trim() || undefined,
    digest: formData.get('digest'),
  });
  if (!parsed.success || !validPhone(parsed.data.phone)) return { error: 'Bilgileri kontrol edin.' };
  const { digest, description, ...contact } = parsed.data;
  try {
    const { cart } = await getCartForCurrentVisitor();
    const snapshot = cartQuote(cart);
    if (!cart || !snapshot || snapshot.digest !== digest) {
      return { error: 'Sepetiniz değişti. Sayfayı yenileyip ürünleri kontrol edin.' };
    }
    // Identical retries for the same cart in a 15-minute window share one record.
    const id = 'cart-' + createHash('sha256').update(JSON.stringify([
      digest, contact, description, Math.floor(Date.now() / 900000),
    ])).digest('hex');
    await prisma.quoteRequest.upsert({
      where: { id }, update: {},
      create: {
        id, ...contact, userId: cart.userId, productName: 'Sepet teklifi', requestedQty: 1,
        description: [...snapshot.lines, ...(description ? ['', 'Müşteri notu: ' + description] : [])].join('\n'),
      },
    });
    return { success: true };
  } catch {
    return { error: 'Teklif talebi gönderilemedi. Lütfen tekrar deneyin.' };
  }
}
