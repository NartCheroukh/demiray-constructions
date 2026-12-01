import type { PhoneContact } from '@/lib/site-settings';

const callingCodes: Record<string, { code: string; keepLeadingZero?: boolean }> = {
  TR: { code: '90' },
  BA: { code: '387' },
  RO: { code: '40' },
  SY: { code: '963' },
  SA: { code: '966' },
  DE: { code: '49' },
  IT: { code: '39', keepLeadingZero: true },
  FR: { code: '33' },
  US: { code: '1' },
};

export function getInternationalPhone(contact: Pick<PhoneContact, 'phone' | 'countryCode'>): string | null {
  const phone = contact.phone.trim();
  if (!/^\+?[\d()\s.-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, '');
  let international: string;
  if (phone.startsWith('+')) {
    international = digits;
  } else if (digits.startsWith('00')) {
    international = digits.slice(2);
  } else {
    const country = contact.countryCode ? callingCodes[contact.countryCode] : undefined;
    if (!country) return null;
    international = digits.startsWith(country.code) && digits.length > 10
      ? digits
      : country.code + (country.keepLeadingZero ? digits : digits.replace(/^0/, ''));
  }
  return /^[1-9]\d{9,14}$/.test(international) ? international : null;
}

export function getPhoneHref(contact: Pick<PhoneContact, 'phone' | 'countryCode'>): string {
  const international = getInternationalPhone(contact);
  return `tel:${international ? `+${international}` : contact.phone.replace(/[^\d+]/g, '')}`;
}

export function getWhatsAppHref(contact: PhoneContact): string | null {
  if (!contact.whatsappEnabled) return null;
  const phone = getInternationalPhone(contact);
  return phone ? `https://wa.me/${phone}` : null;
}

export function sortPhoneContactsByRegion<T extends Pick<PhoneContact, 'countryCode'>>(contacts: readonly T[]): T[] {
  const displayOrder: Record<string, number> = {
    BA: 0,
    RO: 1,
    SY: 2,
    SA: 3,
    FR: 4,
    US: 5,
    TR: 6,
  };

  return [...contacts].sort((left, right) => {
    const leftRank = left.countryCode ? displayOrder[left.countryCode] : undefined;
    const rightRank = right.countryCode ? displayOrder[right.countryCode] : undefined;

    if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank;
    if (leftRank !== undefined) return -1;
    if (rightRank !== undefined) return 1;
    return 0;
  });
}
