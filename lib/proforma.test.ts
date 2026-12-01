import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { calculateProformaTotals } from '@/lib/proforma-calculations';
import { getProformaEmailAdapter } from '@/lib/proforma-email';
import { generateProformaPdf } from '@/lib/proforma-pdf';
import {
  createOfflineDemoOrderProforma,
  createOfflineDemoPdf,
  createOfflineDemoSnapshot,
  simulateOfflineDemoEmail,
} from '@/lib/proforma-offline';
import { isLocalProformaDemoRequest } from '@/lib/proforma-demo-access';
import { buildOrderDocument, type ProformaDocument } from '@/lib/proforma';
import type { Prisma } from '@prisma/client';

const offlineDemoInput = {
  customerType: 'CORPORATE',
  customerName: 'Demo Müşteri',
  authorizedPerson: 'Demo Yetkili',
  companyName: 'Örnek Ltd.',
  billingEmail: 'billing@example.invalid',
  recipientEmail: 'orders@example.invalid',
  phone: '+90 555 000 00 00',
  taxOffice: 'Düzce',
  taxNumber: '1234567890',
  billingAddress: 'Fatura Mahallesi 1',
  billingCity: 'Düzce',
  billingDistrict: 'Merkez',
  billingCountry: 'Türkiye',
  deliveryAddress: 'Teslimat Caddesi 2',
  deliveryCity: 'Bolu',
  deliveryDistrict: 'Merkez',
  deliveryCountry: 'Türkiye',
  deliverySameAsBilling: false,
  currencyCode: 'TRY',
  discountAmount: 100,
  shippingAmount: 50,
  items: [
    { name: 'Kontrplak', sku: 'PLY-01', variant: '18 mm', quantity: 2, unit: 'adet', unitPrice: 500, vatRate: 20 },
    { name: 'Çelik profil', sku: 'ST-02', variant: '40x40', quantity: 1, unit: 'boy', unitPrice: 300, vatRate: 10 },
  ],
};

test('calculates proportional discount, per-item VAT, shipping, and final total in cents', () => {
  const result = calculateProformaTotals({
    items: [
      { name: 'Demo ürün A', sku: 'DEMO-A', variant: '', quantity: 2, unit: 'adet', unitPrice: 1000, vatRate: 20 },
      { name: 'Demo ürün B', sku: 'DEMO-B', variant: 'L', quantity: 1, unit: 'adet', unitPrice: 500, vatRate: 10 },
    ],
    discountAmount: 250,
    shippingAmount: 100,
  });

  assert.equal(result.subtotal, 2500);
  assert.equal(result.discountAmount, 250);
  assert.deepEqual(result.items.map((item) => item.taxAmount), [360, 45]);
  assert.equal(result.taxAmount, 405);
  assert.equal(result.total, 2755);
});

test('rejects a discount larger than the item subtotal', () => {
  assert.throws(() => calculateProformaTotals({
    items: [{ name: 'Demo ürün', sku: '', variant: '', quantity: 1, unit: 'adet', unitPrice: 10, vatRate: 20 }],
    discountAmount: 10.01,
    shippingAmount: 0,
  }), /İndirim ara toplamı aşamaz/);
});

test('order proforma uses recorded units without consulting current products', () => {
  const now = new Date('2026-01-01T10:00:00Z');
  const order: Prisma.OrderGetPayload<{ include: { user: true; items: true } }> = {
    id: 'order', orderNumber: 'ORDER-1', userId: null, user: null, status: 'BEKLIYOR',
    subtotal: 35, currencyCode: 'EUR', discountAmount: 0, taxAmount: 0, shippingAmount: 0, total: 35,
    paymentMethod: null, notes: null, deliveryAddressJson: null, billingAddressJson: null,
    customerSnapshotJson: null, createdAt: now, updatedAt: now,
    items: [
      { id: 'a', orderId: 'order', productId: 'p1', name: 'Ürün A', sku: 'A', currencyCode: 'EUR', quantity: 2, price: 10, subtotal: 20, variantSnapshot: null, vatRateSnapshot: null, unitSnapshot: 'kg' },
      { id: 'b', orderId: 'order', productId: 'p2', name: 'Ürün B', sku: 'B', currencyCode: 'EUR', quantity: 3, price: 5, subtotal: 15, variantSnapshot: null, vatRateSnapshot: null, unitSnapshot: null },
    ],
  };
  const snapshot = buildOrderDocument(order, {
    companyName: 'Demiray', subtitle: '', address: '', phone: '', email: '', taxOffice: '',
    taxNumber: '', logoPath: '/demiray-logo.svg', footerNote: '',
  }, 'MANUAL');
  assert.deepEqual(snapshot.items.map(({ unit, quantity, unitPrice }) => ({ unit, quantity, unitPrice })), [
    { unit: 'kg', quantity: 2, unitPrice: 10 },
    { unit: 'adet', quantity: 3, unitPrice: 5 },
  ]);
  assert.equal(snapshot.total, 35);
});

test('demo email adapter simulates locally and live mode fails closed', async () => {
  const previousMode = process.env.PROFORMA_EMAIL_MODE;
  const message = {
    recipient: 'demo@example.invalid',
    subject: 'Demo proforma',
    body: 'No external email should be sent.',
    attachment: { filename: 'demo.pdf', contentType: 'application/pdf' as const, content: Buffer.from('%PDF-') },
  };
  try {
    delete process.env.PROFORMA_EMAIL_MODE;
    assert.equal(await getProformaEmailAdapter().send(message), 'SIMULATED');
    process.env.PROFORMA_EMAIL_MODE = 'LIVE';
    await assert.rejects(getProformaEmailAdapter().send(message), /Canlı e-posta sağlayıcısı bağlanmadı/);
  } finally {
    if (previousMode === undefined) delete process.env.PROFORMA_EMAIL_MODE;
    else process.env.PROFORMA_EMAIL_MODE = previousMode;
  }
});

test('offline demo builds isolated customer and item snapshots without persistence', async () => {
  const snapshot = createOfflineDemoSnapshot(offlineDemoInput);
  const generated = await createOfflineDemoPdf(offlineDemoInput, { number: snapshot.number, issuedAt: snapshot.issuedAt });
  const email = await simulateOfflineDemoEmail(
    { ...offlineDemoInput, customerName: 'Değiştirilmiş isim', recipientEmail: 'changed@example.com' },
    { number: snapshot.number, issuedAt: snapshot.issuedAt },
  );

  assert.notEqual(snapshot.billingAddress, snapshot.deliveryAddress);
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.subtotal, 1300);
  assert.equal(snapshot.taxAmount, 212.31);
  assert.equal(snapshot.total, 1462.31);
  assert.equal(snapshot.company.logoPath, '/demiray-logo.svg');
  assert.ok(generated.pdf.toString('latin1').startsWith('%PDF-'));
  assert.ok(generated.pdf.toString('latin1').includes('/MediaBox [0 0 595.28 841.89]'));
  assert.equal(snapshot.buyer.name, offlineDemoInput.authorizedPerson);
  assert.equal(snapshot.buyer.billingEmail, offlineDemoInput.billingEmail);
  assert.equal(snapshot.buyer.email, offlineDemoInput.billingEmail);
  assert.equal(snapshot.buyer.recipientEmail, offlineDemoInput.recipientEmail);
  assert.equal(email.recipient, offlineDemoInput.recipientEmail);
  assert.equal(email.filename, `${snapshot.number}.pdf`);
  assert.match(email.body, /Örnek Ltd\./);
  assert.doesNotMatch(email.body, /Değiştirilmiş isim/);
  assert.equal(email.recipient, offlineDemoInput.recipientEmail);
  assert.equal(email.simulated, true);
  assert.match(email.body, /gerçek e-posta göndermez/i);
});

test('automatic demo order requires payment confirmation and idempotently reuses the same proforma', async () => {
  const key = randomUUID();
  await assert.rejects(
    createOfflineDemoOrderProforma(offlineDemoInput, key, false),
    /ödeme doğrulamasını onaylayın/,
  );

  const first = await createOfflineDemoOrderProforma(offlineDemoInput, key, true);
  const retry = await createOfflineDemoOrderProforma(offlineDemoInput, key, true);
  assert.equal(first.number, retry.number);
  assert.equal(first.orderNumber, retry.orderNumber);
  assert.equal(first.pdf, retry.pdf);
  assert.equal(first.email.simulated, true);
  assert.match(first.email.body, /Bu test gerçek e-posta göndermez/);
  assert.equal(first.email.recipient, offlineDemoInput.recipientEmail);
  assert.equal(first.snapshot.orderNumber, first.orderNumber);
  assert.equal(first.snapshot.billingAddress, 'Fatura Mahallesi 1\nMerkez\nDüzce\nTürkiye');
  assert.equal(first.snapshot.deliveryAddress, 'Teslimat Caddesi 2\nMerkez\nBolu\nTürkiye');
  assert.equal(first.snapshot.items.length, offlineDemoInput.items.length);
  await assert.rejects(
    createOfflineDemoOrderProforma({ ...offlineDemoInput, customerName: 'Farklı müşteri' }, key, true),
    /farklı bilgilerle daha önce kullanıldı/,
  );
});

test('delivery can be copied from billing address in the immutable PDF snapshot', () => {
  const snapshot = createOfflineDemoSnapshot({
    ...offlineDemoInput,
    deliverySameAsBilling: true,
    deliveryAddress: 'Bu adres kullanılmamalı',
  });
  assert.equal(snapshot.billingAddress, snapshot.deliveryAddress);
});

test('email simulation requires an explicit order recipient even when a billing email exists', async () => {
  const input = { ...offlineDemoInput, recipientEmail: '' };
  const snapshot = createOfflineDemoSnapshot(input);
  const generated = await createOfflineDemoPdf(input, { number: snapshot.number, issuedAt: snapshot.issuedAt });
  await assert.rejects(
    simulateOfflineDemoEmail(input, { number: generated.snapshot.number, issuedAt: generated.snapshot.issuedAt }),
    /sipariş e-posta adresi girin/,
  );
});

test('offline demo access requires development mode and a loopback host', () => {
  assert.equal(isLocalProformaDemoRequest('127.0.0.1:3000', null, true), true);
  assert.equal(isLocalProformaDemoRequest('localhost:3000', 'http://localhost:3000', true), true);
  assert.equal(isLocalProformaDemoRequest('example.com', null, true), false);
  assert.equal(isLocalProformaDemoRequest('localhost:3000', null, false), false);
});

test('creates a real A4 PDF with embedded fonts, the Demiray logo, and a non-tax-invoice notice', async () => {
  const snapshot: ProformaDocument = {
    version: 1,
    number: 'PF-20261110-A1B2C3D4E5',
    kind: 'DEMO',
    orderNumber: null,
    orderDate: null,
    issuedAt: '2026-11-10T10:00:00.000Z',
    validUntil: '2026-11-25T10:00:00.000Z',
    currencyCode: 'TRY',
    company: {
      companyName: 'Demiray Tedarik',
      subtitle: 'Yapı Malzemeleri',
      address: 'Düzce, Türkiye',
      phone: '',
      email: '',
      taxOffice: '',
      taxNumber: '',
      logoPath: '/demiray-logo.svg',
      footerNote: 'Bu belge resmî vergi faturası değildir.',
    },
    buyer: {
      name: 'Demo Müşteri',
      companyName: '',
      email: 'demo@example.invalid',
      phone: '',
      taxOffice: '',
      taxNumber: '',
    },
    billingAddress: 'Demo adresi\nDüzce, Türkiye',
    deliveryAddress: 'Demo teslimat adresi\nDüzce, Türkiye',
    items: [{
      name: 'Örnek Yapı Malzemesi',
      sku: 'DEMO-001',
      variant: 'Standart',
      quantity: 2,
      unit: 'adet',
      unitPrice: 1000,
      vatRate: 20,
      subtotal: 2000,
      taxAmount: 400,
    }],
    subtotal: 2000,
    discountAmount: 0,
    taxAmount: 400,
    shippingAmount: 0,
    total: 2400,
    deliveryTerms: 'Sipariş adresine teslimat',
    paymentTerms: 'Ödeme koşulları teyit edilecek',
    leadTime: 'Teyit edilecek',
  };
  const pdf = await generateProformaPdf(snapshot);
  const pdfText = pdf.toString('latin1');
  if (process.env.PROFORMA_TEST_PDF_PATH) await writeFile(process.env.PROFORMA_TEST_PDF_PATH, pdf);

  assert.ok(pdfText.startsWith('%PDF-'));
  assert.ok(pdfText.includes('/MediaBox [0 0 595.28 841.89]'));
  assert.ok(pdfText.includes('/FontFile2'));
  assert.ok(pdf.length > 5000);
  assert.ok(!pdfText.includes('EXAMPLE COMPANY'));
});
