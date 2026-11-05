import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export type Office = {
  name: string;
  address: string;
  mapUrl: string;
};

export type SiteContactSettings = {
  companyName: string;
  brandName: string;
  brandSubtitle: string;
  headerAnnouncement: string;
  emails: string[];
  emailLabels: string[];
  phones: string[];
  phoneLabels: string[];
  whatsapps: string[];
  whatsappLabels: string[];
  offices: Office[];
  workingHours: string;
};

const officeSchema = z.object({
  name: z.string(),
  address: z.string(),
  mapUrl: z.string(),
});

function readJsonSetting<T>(value: string, schema: z.ZodType<T>, key: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Site ayarı "${key}" geçerli JSON içermiyor.`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new Error(`Site ayarı "${key}" beklenen biçimde değil.`);
  return result.data;
}

export async function getSiteContactSettings(): Promise<SiteContactSettings> {
  const settings = await prisma.siteSetting.findMany({
    where: {
      key: {
        in: [
          'company_name',
          'brand_name',
          'brand_subtitle',
          'header_announcement',
          'email',
          'contact_emails',
          'contact_email_labels',
          'phone',
          'whatsapp',
          'address',
          'contact_phones',
          'contact_phone_labels',
          'contact_whatsapps',
          'contact_whatsapp_labels',
          'offices',
          'working_hours',
        ],
      },
    },
  });
  const values = new Map(settings.map(({ key, value }) => [key, value]));
  const legacyPhone = values.get('phone') ?? '';
  const legacyWhatsapp = values.get('whatsapp') ?? '';
  const legacyEmail = values.get('email') ?? '';
  const legacyAddress = values.get('address') ?? 'Düzce, Türkiye';
  const phones = values.has('contact_phones')
    ? readJsonSetting(values.get('contact_phones')!, z.array(z.string()).max(3), 'contact_phones')
    : [legacyPhone, '', ''];
  const phoneLabels = values.has('contact_phone_labels')
    ? readJsonSetting(values.get('contact_phone_labels')!, z.array(z.string().max(40)).max(3), 'contact_phone_labels')
    : ['Telefon', 'Telefon 2', 'Telefon 3'];
  const whatsapps = values.has('contact_whatsapps')
    ? readJsonSetting(values.get('contact_whatsapps')!, z.array(z.string()).max(3), 'contact_whatsapps')
    : [legacyWhatsapp, '', ''];
  const whatsappLabels = values.has('contact_whatsapp_labels')
    ? readJsonSetting(values.get('contact_whatsapp_labels')!, z.array(z.string().max(40)).max(3), 'contact_whatsapp_labels')
    : ['WhatsApp', 'WhatsApp 2', 'WhatsApp 3'];
  const emails = values.has('contact_emails')
    ? readJsonSetting(values.get('contact_emails')!, z.array(z.string()).max(3), 'contact_emails')
    : [legacyEmail, '', ''];
  const emailLabels = values.has('contact_email_labels')
    ? readJsonSetting(values.get('contact_email_labels')!, z.array(z.string().max(40)).max(3), 'contact_email_labels')
    : ['E-posta', 'E-posta 2', 'E-posta 3'];
  const offices = values.has('offices')
    ? readJsonSetting(values.get('offices')!, z.array(officeSchema).max(20), 'offices')
    : [{ name: 'Merkez Ofis', address: legacyAddress, mapUrl: '' }];

  return {
    companyName: values.get('company_name') ?? 'Demiraytedarik.com',
    brandName: values.get('brand_name') ?? 'DEMİRAY',
    brandSubtitle: values.get('brand_subtitle') ?? 'TEDARİK.COM',
    headerAnnouncement: values.get('header_announcement') ?? 'Türkiye genelinde hızlı teslimat · kaliteli inşaat malzemeleri',
    emails: [...emails, '', '', ''].slice(0, 3),
    emailLabels: [...emailLabels, 'E-posta', 'E-posta 2', 'E-posta 3'].slice(0, 3),
    phones: [...phones, '', '', ''].slice(0, 3),
    phoneLabels: [...phoneLabels, 'Telefon', 'Telefon 2', 'Telefon 3'].slice(0, 3),
    whatsapps: [...whatsapps, '', '', ''].slice(0, 3),
    whatsappLabels: [...whatsappLabels, 'WhatsApp', 'WhatsApp 2', 'WhatsApp 3'].slice(0, 3),
    offices,
    workingHours: values.get('working_hours') ?? 'Pazartesi - Cumartesi, 08:30 - 18:30',
  };
}
