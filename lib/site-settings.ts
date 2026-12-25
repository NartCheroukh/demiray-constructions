import { cache } from 'react';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export type Office = {
  name: string;
  address: string;
  mapUrl: string;
};

const istanbulOffice = {
  address: 'Ayvansaray, Sultan Çeşmesi Cd. No:23, 34087 Fatih/İstanbul',
  coordinates: '41.0321412,28.9421947',
  mapUrl: 'https://www.google.com/maps/place/Ayvansaray,+Sultan+%C3%87e%C5%9Fmesi+Cd.+No:23,+34087+Fatih%2F%C4%B0stanbul/@41.0321412,28.9421947,718m/data=!3m1!1e3!4m15!1m8!3m7!1s0x14caba1ab327e501:0x281b9ea2c8bad096!2sAyvansaray,+Sultan+%C3%87e%C5%9Fmesi+Cd.+No:23,+34087+Fatih%2F%C4%B0stanbul!3b1!8m2!3d41.0321412!4d28.9421947!16s%2Fg%2F11vkc896wq!3m5!1s0x14caba1ab327e501:0x281b9ea2c8bad096!8m2!3d41.0321412!4d28.9421947!16s%2Fg%2F11vkc896wq',
};

export function getIstanbulOffice(office: Office) {
  const city = office.address.trim().toLocaleLowerCase('tr-TR');
  return office.name.toLocaleLowerCase('tr-TR').includes('merkez ofis')
    && /^istanbul(?:\s*[,/]\s*türkiye)?$/.test(city) ? istanbulOffice : null;
}

export type PhoneContact = {
  label: string;
  phone: string;
  countryCode: string | null;
  whatsappEnabled: boolean;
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
  phoneContacts: PhoneContact[];
  offices: Office[];
  workingHours: string;
};

const officeSchema = z.object({
  name: z.string(),
  address: z.string(),
  mapUrl: z.string(),
});

const phoneContactSchema = z.object({
  label: z.string().max(40),
  phone: z.string().max(40),
  countryCode: z.string().regex(/^[A-Z]{2}$/).nullable(),
  whatsappEnabled: z.boolean(),
});

const existingPhoneCountryLabels: Record<string, string> = {
  'bosna hersek': 'BA',
  'bosna and herzegovina': 'BA',
  'bosnia and herzegovina': 'BA',
  'romanya': 'RO',
  'romania': 'RO',
  'türkiye': 'TR',
  'turkiye': 'TR',
  'turkey': 'TR',
  'suriye': 'SY',
  'syria': 'SY',
  'suudi arabistan': 'SA',
  'saudi arabia': 'SA',
  'abd': 'US',
  'amerika birlesik devletleri': 'US',
  'united states': 'US',
  'united states of america': 'US',
  'usa': 'US',
  'florida': 'US',
  'almanya': 'DE',
  'germany': 'DE',
  'italya': 'IT',
  'italy': 'IT',
};

function inferExistingPhoneCountryCode(label: string, phone: string): string | null {
  const normalizedLabel = label.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [countryName, countryCode] of Object.entries(existingPhoneCountryLabels)) {
    const normalizedName = countryName.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (normalizedLabel.includes(normalizedName)) return countryCode;
  }

  const internationalPhone = phone.trim().replace(/^00/, '+');
  if (!internationalPhone.startsWith('+')) return null;
  const digits = internationalPhone.replace(/\D/g, '');
  const callingCodes: Array<[string, string]> = [
    ['966', 'SA'],
    ['963', 'SY'],
    ['387', 'BA'],
    ['49', 'DE'],
    ['40', 'RO'],
    ['39', 'IT'],
    ['90', 'TR'],
  ];
  return callingCodes.find(([callingCode]) => digits.startsWith(callingCode))?.[1] ?? null;
}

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

// Deduplicated per request: header, footer and pages all read the same rows.
const readContactSettingRows = cache(() =>
  prisma.siteSetting.findMany({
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
          'address',
          'contact_phones',
          'contact_phone_labels',
          'contact_phone_contacts',
          'offices',
          'working_hours',
        ],
      },
    },
    select: { key: true, value: true },
  }),
);

export async function getSiteContactSettings(options?: { useDefaultAddress?: boolean }): Promise<SiteContactSettings> {
  const settings = await readContactSettingRows();
  return resolveSiteContactSettings(settings, options);
}

export function resolveSiteContactSettings(
  settings: Array<{ key: string; value: string }>,
  options?: { useDefaultAddress?: boolean },
): SiteContactSettings {
  const values = new Map(settings.map(({ key, value }) => [key, value]));
  const legacyPhone = values.get('phone') ?? '';
  const legacyEmail = values.get('email') ?? '';
  const legacyAddress = values.get('address') ?? (options?.useDefaultAddress === false ? '' : 'Düzce, Türkiye');
  const phones = values.has('contact_phones')
    ? readJsonSetting(values.get('contact_phones')!, z.array(z.string()).max(10), 'contact_phones')
    : [legacyPhone, '', ''];
  const phoneLabels = values.has('contact_phone_labels')
    ? readJsonSetting(values.get('contact_phone_labels')!, z.array(z.string().max(40)).max(10), 'contact_phone_labels')
    : [];
  const storedPhoneContacts = values.has('contact_phone_contacts')
    ? readJsonSetting(values.get('contact_phone_contacts')!, z.array(phoneContactSchema).max(10), 'contact_phone_contacts')
    : null;
  const contactCount = Math.max(3, phones.length, phoneLabels.length);
  const resolvedPhoneLabels = Array.from({ length: contactCount }, (_, index) => {
    const label = phoneLabels[index] ?? '';
    const defaultLabel = index === 0 ? 'Telefon' : `Telefon ${index + 1}`;
    return !label.trim() || label.trim() === defaultLabel
      ? (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`)
      : label;
  });
  const phoneContacts = Array.from({ length: Math.max(contactCount, storedPhoneContacts?.length ?? 0) }, (_, index) => {
    const storedContact = storedPhoneContacts?.[index];
    const label = storedContact?.label ?? resolvedPhoneLabels[index] ?? (index === 0 ? 'Telefon / WhatsApp' : `Telefon / WhatsApp ${index + 1}`);
    const phone = storedContact?.phone ?? phones[index] ?? '';
    return {
      label,
      phone,
      countryCode: storedContact ? storedContact.countryCode : inferExistingPhoneCountryCode(label, phone),
      whatsappEnabled: storedContact?.whatsappEnabled ?? true,
    };
  });
  const emails = values.has('contact_emails')
    ? readJsonSetting(values.get('contact_emails')!, z.array(z.string()).max(10), 'contact_emails')
    : [legacyEmail, '', ''];
  const emailLabels = values.has('contact_email_labels')
    ? readJsonSetting(values.get('contact_email_labels')!, z.array(z.string().max(40)).max(10), 'contact_email_labels')
    : ['E-posta', 'E-posta 2', 'E-posta 3'];
  const resolvedEmailLabels = Array.from({ length: Math.max(3, emails.length, emailLabels.length) }, (_, index) =>
    emailLabels[index] ?? (index === 0 ? 'E-posta' : `E-posta ${index + 1}`),
  );
  const offices = values.has('offices')
    ? readJsonSetting(values.get('offices')!, z.array(officeSchema).max(20), 'offices')
    : [{ name: 'Merkez Ofis', address: legacyAddress, mapUrl: '' }];

  return {
    companyName: values.get('company_name') ?? 'Demiraytedarik.com',
    brandName: values.get('brand_name') ?? 'DEMİRAY',
    brandSubtitle: values.get('brand_subtitle') ?? 'TEDARİK.COM',
    headerAnnouncement: values.get('header_announcement') ?? 'Türkiye genelinde hızlı teslimat · kaliteli inşaat malzemeleri',
    emails: Array.from({ length: contactCount }, (_, index) => emails[index] ?? ''),
    emailLabels: resolvedEmailLabels,
    phones: Array.from({ length: contactCount }, (_, index) => phones[index] ?? ''),
    phoneLabels: resolvedPhoneLabels,
    phoneContacts,
    offices,
    workingHours: values.get('working_hours') ?? 'Pazartesi - Cumartesi, 08:30 - 18:30',
  };
}
