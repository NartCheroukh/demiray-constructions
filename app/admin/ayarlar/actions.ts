'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import countryCodes from '@/lib/country-codes.json';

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

const phoneContactSchema = z.object({
  label: z.string().trim().max(40),
  phone: phoneSchema,
  countryCode: z.string().regex(/^[A-Z]{2}$/).refine(
    (countryCode) => countryCodes.includes(countryCode),
    'Ülke seçimini kontrol edin.',
  ).nullable(),
  whatsappEnabled: z.boolean(),
});

const emailContactSchema = z.object({
  label: z.string().trim().max(40),
  value: z.union([z.literal(''), z.string().trim().email().max(254)]),
});

const settingsSchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  brandName: z.string().trim().min(1).max(80),
  brandSubtitle: z.string().trim().max(100),
  headerAnnouncement: z.string().trim().max(180),
  emails: z.array(emailContactSchema).max(10),
  workingHours: z.string().trim().max(160),
  phones: z.array(phoneContactSchema).max(10),
  offices: z.array(officeSchema).max(20),
});

export async function saveSiteSettings(formData: FormData): Promise<{ success?: string; error?: string }> {
  const admin = await requireAdmin();
  let offices: unknown;
  let phoneContacts: unknown;
  let emails: unknown;
  try {
    offices = JSON.parse(String(formData.get('offices') ?? ''));
    phoneContacts = JSON.parse(String(formData.get('phoneContacts') ?? ''));
    emails = JSON.parse(String(formData.get('emails') ?? ''));
  } catch {
    return { error: 'İletişim ve ofis bilgilerini kontrol edin.' };
  }

  const result = settingsSchema.safeParse({
    companyName: formData.get('companyName'),
    brandName: formData.get('brandName'),
    brandSubtitle: formData.get('brandSubtitle'),
    headerAnnouncement: formData.get('headerAnnouncement'),
    emails,
    workingHours: formData.get('workingHours'),
    phones: phoneContacts,
    offices,
  });
  if (!result.success) return { error: result.error.issues[0]?.message ?? 'Site ayarlarını kontrol edin.' };

  const { companyName, brandName, brandSubtitle, headerAnnouncement, workingHours } = result.data;
  const savedPhones = result.data.phones.map(({ phone }) => phone);
  const phoneLabels = result.data.phones.map(({ label }) => label);
  const savedEmails = result.data.emails.map(({ value }) => value);
  const emailLabels = result.data.emails.map(({ label }) => label);
  const firstOffice = result.data.offices[0];
  const savedSettings = [
    ['company_name', companyName],
    ['brand_name', brandName],
    ['brand_subtitle', brandSubtitle],
    ['header_announcement', headerAnnouncement],
    ['email', savedEmails.find(Boolean) ?? ''],
    ['contact_emails', JSON.stringify(savedEmails)],
    ['contact_email_labels', JSON.stringify(emailLabels)],
    ['working_hours', workingHours],
    ['contact_phones', JSON.stringify(savedPhones)],
    ['contact_phone_labels', JSON.stringify(phoneLabels)],
    ['contact_phone_contacts', JSON.stringify(result.data.phones)],
    ['contact_whatsapps', JSON.stringify(savedPhones)],
    ['contact_whatsapp_labels', JSON.stringify(phoneLabels)],
    ['offices', JSON.stringify(result.data.offices)],
    ['phone', savedPhones.find(Boolean) ?? ''],
    ['whatsapp', savedPhones.find(Boolean) ?? ''],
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
          phoneCount: savedPhones.filter(Boolean).length,
          whatsappCount: savedPhones.filter(Boolean).length,
          emailCount: savedEmails.filter(Boolean).length,
          officeCount: result.data.offices.length,
        }),
      },
    }),
  ]);

  revalidatePath('/', 'layout');
  revalidatePath('/admin/ayarlar');
  return { success: 'Site ayarları kaydedildi.' };
}
