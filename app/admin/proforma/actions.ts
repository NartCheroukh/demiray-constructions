'use server';

import { ProformaEmailStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import {
  createDemoProforma,
  createOrderProforma,
  proformaCompanySchema,
  recordProformaEmail,
  saveProformaCompanySettings,
  simulateProformaEmail,
} from '@/lib/proforma';

function readFormNumber(formData: FormData, key: string) {
  const raw = formData.get(key);
  return typeof raw === 'string' && raw.trim() ? Number(raw) : 0;
}

function readItems(formData: FormData) {
  const raw = formData.get('items');
  if (typeof raw !== 'string' || raw.length > 100_000) throw new Error('Ürün listesi geçersiz veya çok büyük.');
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Ürün listesini kontrol edin.');
  }
}

export async function createDemoProformaAction(formData: FormData) {
  const admin = await requireAdmin();
  const proforma = await createDemoProforma({
    customerName: formData.get('customerName'),
    companyName: formData.get('companyName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    taxOffice: formData.get('taxOffice'),
    taxNumber: formData.get('taxNumber'),
    billingAddress: formData.get('billingAddress'),
    deliveryAddress: formData.get('deliveryAddress'),
    currencyCode: formData.get('currencyCode'),
    discountAmount: readFormNumber(formData, 'discountAmount'),
    shippingAmount: readFormNumber(formData, 'shippingAmount'),
    items: readItems(formData),
  }, admin.id);
  revalidatePath('/admin/proforma');
  redirect(`/admin/proforma/${proforma.id}?created=1`);
}

export async function createOrderProformaAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.string().cuid().safeParse(formData.get('orderId'));
  if (!parsed.success) throw new Error('Sipariş numarası geçerli değil.');
  const proforma = await createOrderProforma(parsed.data, admin.id);
  revalidatePath('/admin/proforma');
  redirect(`/admin/proforma/${proforma.id}`);
}

export async function saveProformaSettingsAction(formData: FormData) {
  const admin = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = proformaCompanySchema.safeParse({
    companyName: formData.get('companyName'),
    subtitle: formData.get('subtitle'),
    address: formData.get('address'),
    phone: formData.get('phone'),
    email: formData.get('email'),
    taxOffice: formData.get('taxOffice'),
    taxNumber: formData.get('taxNumber'),
    logoPath: formData.get('logoPath'),
    footerNote: formData.get('footerNote'),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Proforma ayarlarını kontrol edin.');
  await saveProformaCompanySettings(parsed.data, admin.id);
  revalidatePath('/admin/proforma');
  revalidatePath('/admin/proforma/ayarlar');
  redirect('/admin/proforma/ayarlar?saved=1');
}

export async function previewProformaEmailAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.string().cuid().safeParse(formData.get('proformaId'));
  if (!parsed.success) throw new Error('Proforma numarası geçerli değil.');
  await recordProformaEmail(parsed.data, ProformaEmailStatus.PREVIEW, admin.id);
  revalidatePath(`/admin/proforma/${parsed.data}`);
  redirect(`/admin/proforma/${parsed.data}?email=preview`);
}

export async function simulateProformaEmailAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.string().cuid().safeParse(formData.get('proformaId'));
  if (!parsed.success) throw new Error('Proforma numarası geçerli değil.');
  const status = await simulateProformaEmail(parsed.data, admin.id);
  revalidatePath(`/admin/proforma/${parsed.data}`);
  redirect(`/admin/proforma/${parsed.data}?email=${status === ProformaEmailStatus.SIMULATED ? 'simulated' : 'disabled'}`);
}
