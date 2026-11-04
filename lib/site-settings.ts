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
  email: string;
  phones: string[];
  whatsapps: string[];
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
          'phone',
          'whatsapp',
          'address',
          'contact_phones',
          'contact_whatsapps',
          'offices',
          'working_hours',
        ],
      },
    },
  });
  const values = new Map(settings.map(({ key, value }) => [key, value]));
  const legacyPhone = values.get('phone') ?? '';
  const legacyWhatsapp = values.get('whatsapp') ?? '';
  const legacyAddress = values.get('address') ?? 'Düzce, Türkiye';
  const phones = values.has('contact_phones')
    ? readJsonSetting(values.get('contact_phones')!, z.array(z.string()).max(3), 'contact_phones')
    : [legacyPhone, '', ''];
  const whatsapps = values.has('contact_whatsapps')
    ? readJsonSetting(values.get('contact_whatsapps')!, z.array(z.string()).max(3), 'contact_whatsapps')
    : [legacyWhatsapp, '', ''];
  const offices = values.has('offices')
    ? readJsonSetting(values.get('offices')!, z.array(officeSchema).max(20), 'offices')
    : [{ name: 'Merkez Ofis', address: legacyAddress, mapUrl: '' }];

  return {
    companyName: values.get('company_name') ?? 'Demiraytedarik.com',
    brandName: values.get('brand_name') ?? 'DEMİRAY',
    brandSubtitle: values.get('brand_subtitle') ?? 'TEDARİK.COM',
    headerAnnouncement: values.get('header_announcement') ?? 'Türkiye genelinde hızlı teslimat · kaliteli inşaat malzemeleri',
    email: values.get('email') ?? '',
    phones: [...phones, '', '', ''].slice(0, 3),
    whatsapps: [...whatsapps, '', '', ''].slice(0, 3),
    offices,
    workingHours: values.get('working_hours') ?? 'Pazartesi - Cumartesi, 08:30 - 18:30',
  };
}
