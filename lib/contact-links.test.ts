import assert from 'node:assert/strict';
import test from 'node:test';
import { getInternationalPhone, getPhoneHref, getWhatsAppHref, sortPhoneContactsByRegion } from './contact-links';

test('phone links normalize local and international contact settings', () => {
  const turkey = { label: 'Türkiye', phone: '0212 000 00 01', countryCode: 'TR', whatsappEnabled: true };
  assert.equal(getPhoneHref(turkey), 'tel:+902120000001');
  assert.equal(getWhatsAppHref(turkey), 'https://wa.me/902120000001');
  assert.equal(getInternationalPhone({ phone: '00 33 6 00 00 00 01', countryCode: 'FR' }), '33600000001');
  assert.equal(getInternationalPhone({ phone: '+90 501 000 00 01', countryCode: 'SY' }), '905010000001');
  assert.equal(getInternationalPhone({ phone: '06 00 00 00 01', countryCode: 'FR' }), '33600000001');
  assert.equal(getInternationalPhone({ phone: '02 1234 5678', countryCode: 'IT' }), '390212345678');
});

test('WhatsApp is hidden for disabled, invalid, or ambiguous local numbers', () => {
  const contact = { label: '', phone: '0212 000 00 01', countryCode: 'TR', whatsappEnabled: false };
  assert.equal(getWhatsAppHref(contact), null);
  assert.equal(getWhatsAppHref({ ...contact, whatsappEnabled: true, countryCode: null }), null);
  assert.equal(getWhatsAppHref({ ...contact, whatsappEnabled: true, phone: 'invalid' }), null);
});

test('phone contacts follow the requested regional display order', () => {
  const contacts = [
    { countryCode: 'TR', phone: '1' },
    { countryCode: 'FR', phone: '2' },
    { countryCode: 'SY', phone: '3' },
    { countryCode: 'BA', phone: '4' },
    { countryCode: 'SA', phone: '5' },
    { countryCode: 'US', phone: '6' },
    { countryCode: 'RO', phone: '7' },
  ];

  assert.deepEqual(
    sortPhoneContactsByRegion(contacts).map((contact) => contact.countryCode),
    ['BA', 'RO', 'SY', 'SA', 'FR', 'US', 'TR'],
  );
});
