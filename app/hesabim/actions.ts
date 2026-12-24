'use server';

import { revalidatePath } from 'next/cache';
import { validPhone, validName } from '@/lib/store-input';
import { z } from 'zod';
import { compare, hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireCustomer } from '@/lib/customer-access';

const addressSchema = z.object({
  label: z.string().trim().min(2).max(60),
  firstName: z.string().trim().refine(validName),
  lastName: z.string().trim().refine(validName),
  phone: z.string().trim().max(24),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  neighborhood: z.string().trim().max(100).optional(),
  addressLine1: z.string().trim().min(8).max(300),
  postalCode: z.string().trim().max(16).optional(),
  company: z.string().trim().max(160).optional(),
  taxOffice: z.string().trim().max(100).optional(),
  taxNumber: z.string().trim().max(32).optional(),
  isDefault: z.boolean(),
  isDefaultBilling: z.boolean(),
});

const value = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

export async function updateCustomerProfile(formData: FormData) {
  const user = await requireCustomer();
  const firstName = value(formData, 'firstName');
  const lastName = value(formData, 'lastName');
  const name = `${firstName} ${lastName}`.trim();
  const phone = value(formData, 'phone').replace(/[\s().-]/g, '');
  const companyName = value(formData, 'companyName');
  if (!validName(firstName) || !validName(lastName) || !validPhone(phone) || companyName.length > 160) return 'Profil bilgilerini kontrol edin.';
  await prisma.user.update({ where: { id: user.id }, data: { name, firstName, lastName, phone, companyName: companyName || null } });
  revalidatePath('/hesabim', 'layout');
  return undefined;
}

export async function changeCustomerPassword(formData: FormData) {
  const user = await requireCustomer();
  const parsed = z.object({ current: z.string().min(1), next: z.string().min(10).max(128).regex(/[A-Za-z]/).regex(/[0-9]/), confirmation: z.string() }).refine((data) => data.next === data.confirmation).safeParse({ current: formData.get('currentPassword'), next: formData.get('newPassword'), confirmation: formData.get('confirmation') });
  if (!parsed.success) return 'Yeni şifre 10–128 karakter, harf ve rakam içermeli ve tekrar alanıyla eşleşmelidir.';
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!account?.passwordHash || !(await compare(parsed.data.current, account.passwordHash))) return 'Mevcut şifre hatalı.';
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hash(parsed.data.next, 12) } });
  revalidatePath('/hesabim/ayarlar');
  return undefined;
}

export async function saveCustomerAddress(formData: FormData) {
  const user = await requireCustomer();
  const id = value(formData, 'id');
  const parsed = addressSchema.safeParse({
    label: value(formData, 'label'), firstName: value(formData, 'firstName'), lastName: value(formData, 'lastName'),
    phone: value(formData, 'phone').replace(/[\s().-]/g, ''), city: value(formData, 'city'), district: value(formData, 'district'),
    neighborhood: value(formData, 'neighborhood') || undefined, addressLine1: value(formData, 'addressLine1'),
    postalCode: value(formData, 'postalCode') || undefined, company: value(formData, 'company') || undefined,
    taxOffice: value(formData, 'taxOffice') || undefined, taxNumber: value(formData, 'taxNumber') || undefined,
    isDefault: formData.get('isDefault') === 'on', isDefaultBilling: formData.get('isDefaultBilling') === 'on',
  });
  if (!parsed.success || !validPhone(parsed.data.phone)) return 'Adres bilgilerini kontrol edin.';
  if (id && !(await prisma.address.findFirst({ where: { id, userId: user.id }, select: { id: true } }))) return 'Adres bulunamadı.';

  await prisma.$transaction(async (transaction) => {
    if (parsed.data.isDefault) await transaction.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    if (parsed.data.isDefaultBilling) await transaction.address.updateMany({ where: { userId: user.id }, data: { isDefaultBilling: false } });
    if (id) await transaction.address.update({ where: { id, userId: user.id }, data: parsed.data });
    else await transaction.address.create({ data: { ...parsed.data, userId: user.id } });
  });
  revalidatePath('/hesabim/adresler');
  return undefined;
}

export async function deleteCustomerAddress(formData: FormData) {
  const user = await requireCustomer();
  const id = value(formData, 'id');
  if (!id) return 'Adres bulunamadı.';
  await prisma.address.deleteMany({ where: { id, userId: user.id } });
  revalidatePath('/hesabim/adresler');
  return undefined;
}

export async function addFavorite(formData: FormData) {
  const user = await requireCustomer();
  const productId = value(formData, 'productId');
  const product = await prisma.product.findFirst({ where: { id: productId, isActive: true }, select: { id: true } });
  if (!product) throw new Error('Ürün bulunamadı.');
  const wishlist = await prisma.wishlist.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {}, select: { id: true } });
  const existing = await prisma.wishlistItem.findFirst({ where: { wishlistId: wishlist.id, productId }, select: { id: true } });
  if (!existing) await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId } });
  revalidatePath('/hesabim/favoriler');
}

export async function setCustomerFavorite(productId: string, isFavorite: boolean) {
  const user = await requireCustomer();
  const parsed = z.object({ productId: z.string().min(1).max(64), isFavorite: z.boolean() }).safeParse({ productId, isFavorite });
  if (!parsed.success) throw new Error('Favori bilgisi geçersiz.');

  if (!isFavorite) {
    await prisma.wishlistItem.deleteMany({ where: { productId, wishlist: { userId: user.id } } });
    revalidatePath('/hesabim/favoriler');
    return { success: true };
  }

  const product = await prisma.product.findFirst({ where: { id: productId, isActive: true }, select: { id: true } });
  if (!product) return { success: false };
  const wishlist = await prisma.wishlist.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {}, select: { id: true } });
  const existing = await prisma.wishlistItem.findFirst({ where: { wishlistId: wishlist.id, productId }, select: { id: true } });
  if (!existing) await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId } });
  revalidatePath('/hesabim/favoriler');
  return { success: true };
}

export async function mergeGuestFavorites(productIds: unknown) {
  const user = await requireCustomer();
  const parsed = z.array(z.string().min(1).max(64)).max(200).safeParse(productIds);
  if (!parsed.success || !parsed.data.length) return { success: parsed.success };

  const activeProducts = await prisma.product.findMany({ where: { id: { in: [...new Set(parsed.data)] }, isActive: true }, select: { id: true } });
  if (!activeProducts.length) return { success: true };
  await prisma.$transaction(async (transaction) => {
    const wishlist = await transaction.wishlist.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {}, select: { id: true } });
    const existing = await transaction.wishlistItem.findMany({ where: { wishlistId: wishlist.id, productId: { in: activeProducts.map((product) => product.id) } }, select: { productId: true } });
    const existingIds = new Set(existing.map((item) => item.productId));
    const missing = activeProducts.filter((product) => !existingIds.has(product.id));
    if (missing.length) await transaction.wishlistItem.createMany({ data: missing.map((product) => ({ wishlistId: wishlist.id, productId: product.id })) });
  });
  revalidatePath('/hesabim/favoriler');
  return { success: true };
}

export async function removeFavorite(formData: FormData) {
  const user = await requireCustomer();
  const productId = value(formData, 'productId');
  await prisma.wishlistItem.deleteMany({ where: { productId, wishlist: { userId: user.id } } });
  revalidatePath('/hesabim/favoriler');
}
