'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

const phoneSchema = z.string().trim().max(40).refine(
  (value) => {
    if (!value) return true;
    const digits = value.replace(/\D/g, '');
    return /^[+\d()\s.-]+$/.test(value) && digits.length >= 10 && digits.length <= 15;
  },
  'Telefon numaralarını kontrol edin.',
);

const officeSchema = z.object({
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(300),
  mapUrl: z.string().trim().max(500).refine(
    (value) => !value || /^https:\/\/\S+$/i.test(value),
    'Harita bağlantısı HTTPS ile başlamalıdır.',
  ),
});

const settingsSchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  brandName: z.string().trim().min(1).max(80),
  brandSubtitle: z.string().trim().max(100),
  headerAnnouncement: z.string().trim().max(180),
  emails: z.array(z.union([z.literal(''), z.string().trim().email().max(254)])).length(3),
  emailLabels: z.array(z.string().trim().max(40)).length(3),
  workingHours: z.string().trim().max(160),
  phoneLabels: z.array(z.string().trim().max(40)).length(3),
  whatsappLabels: z.array(z.string().trim().max(40)).length(3),
  phones: z.array(phoneSchema).length(3),
  whatsapps: z.array(phoneSchema).length(3),
  offices: z.array(officeSchema).max(20),
});

export async function saveSiteSettings(formData: FormData): Promise<{ success?: string; error?: string }> {
  const admin = await requireAdmin();
  let offices: unknown;
  try {
    offices = JSON.parse(String(formData.get('offices') ?? ''));
  } catch {
    return { error: 'Ofis bilgilerini kontrol edin.' };
  }

  const result = settingsSchema.safeParse({
    companyName: formData.get('companyName'),
    brandName: formData.get('brandName'),
    brandSubtitle: formData.get('brandSubtitle'),
    headerAnnouncement: formData.get('headerAnnouncement'),
    emails: [1, 2, 3].map((index) => formData.get(`email${index}`) ?? ''),
    emailLabels: [1, 2, 3].map((index) => formData.get(`emailLabel${index}`) ?? ''),
    workingHours: formData.get('workingHours'),
    phoneLabels: [1, 2, 3].map((index) => formData.get(`phoneLabel${index}`) ?? ''),
    whatsappLabels: [1, 2, 3].map((index) => formData.get(`whatsappLabel${index}`) ?? ''),
    phones: [1, 2, 3].map((index) => formData.get(`phone${index}`) ?? ''),
    whatsapps: [1, 2, 3].map((index) => formData.get(`whatsapp${index}`) ?? ''),
    offices,
  });
  if (!result.success) return { error: result.error.issues[0]?.message ?? 'Site ayarlarını kontrol edin.' };

  const { companyName, brandName, brandSubtitle, headerAnnouncement, emails, emailLabels, workingHours, phoneLabels, whatsappLabels, phones, whatsapps } = result.data;
  const firstOffice = result.data.offices[0];
  const savedSettings = [
    ['company_name', companyName],
    ['brand_name', brandName],
    ['brand_subtitle', brandSubtitle],
    ['header_announcement', headerAnnouncement],
    ['email', emails.find(Boolean) ?? ''],
    ['contact_emails', JSON.stringify(emails)],
    ['contact_email_labels', JSON.stringify(emailLabels)],
    ['working_hours', workingHours],
    ['contact_phones', JSON.stringify(phones)],
    ['contact_phone_labels', JSON.stringify(phoneLabels)],
    ['contact_whatsapps', JSON.stringify(whatsapps)],
    ['contact_whatsapp_labels', JSON.stringify(whatsappLabels)],
    ['offices', JSON.stringify(result.data.offices)],
    ['phone', phones.find(Boolean) ?? ''],
    ['whatsapp', whatsapps.find(Boolean) ?? ''],
    ['address', firstOffice?.address ?? ''],
  ] as const;

  await prisma.$transaction([
    ...savedSettings.map(([key, value]) => prisma.siteSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    })),
    prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'site_settings_updated',
        entity: 'SiteSetting',
        metadata: JSON.stringify({
          phoneCount: phones.filter(Boolean).length,
          whatsappCount: whatsapps.filter(Boolean).length,
          emailCount: emails.filter(Boolean).length,
          officeCount: result.data.offices.length,
        }),
      },
    }),
  ]);

  revalidatePath('/', 'layout');
  revalidatePath('/admin/ayarlar');
  return { success: 'Site ayarları kaydedildi.' };
}
