import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { calculateProformaTotals } from '@/lib/proforma-calculations';
import { getMockProformaEmailAdapter } from '@/lib/proforma-email';
import { generateProformaPdf } from '@/lib/proforma-pdf';
import type { ProformaDocument } from '@/lib/proforma';

const emailSchema = z.union([z.literal(''), z.string().trim().email().max(254)]);

const inputSchema = z.object({
  customerType: z.enum(['INDIVIDUAL', 'CORPORATE']),
  customerName: z.string().trim().min(1).max(180),
  authorizedPerson: z.string().trim().max(180),
  companyName: z.string().trim().max(180),
  billingEmail: emailSchema,
  recipientEmail: emailSchema,
  phone: z.string().trim().max(50),
  taxOffice: z.string().trim().max(100),
  taxNumber: z.string().trim().max(50),
  billingAddress: z.string().trim().min(1).max(1200),
  billingCity: z.string().trim().min(1).max(120),
  billingDistrict: z.string().trim().min(1).max(120),
  billingCountry: z.string().trim().min(1).max(120),
  deliveryAddress: z.string().trim().max(1200),
  deliveryCity: z.string().trim().max(120),
  deliveryDistrict: z.string().trim().max(120),
  deliveryCountry: z.string().trim().max(120),
  deliverySameAsBilling: z.boolean(),
  currencyCode: z.enum(['TRY', 'EUR', 'USD', 'GBP']),
  discountAmount: z.number().finite().min(0).max(1_000_000_000),
  shippingAmount: z.number().finite().min(0).max(1_000_000_000),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(180),
    sku: z.string().trim().max(80),
    variant: z.string().trim().max(120),
    quantity: z.number().int().min(1).max(100_000),
    unit: z.string().trim().min(1).max(30),
    unitPrice: z.number().finite().min(0).max(1_000_000_000),
    vatRate: z.number().finite().min(0).max(100).nullable(),
  })).min(1).max(100),
}).superRefine((input, context) => {
  if (input.customerType === 'CORPORATE' && (!input.companyName || !input.taxOffice || !input.taxNumber)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Kurumsal fatura için şirket unvanı, vergi dairesi ve vergi numarası gereklidir.' });
  }
  if (!input.deliverySameAsBilling && (!input.deliveryAddress || !input.deliveryCity || !input.deliveryDistrict || !input.deliveryCountry)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Teslimat adresi, il, ilçe ve ülke alanlarını doldurun.' });
  }
});

export type OfflineDocumentIdentity = {
  number: string;
  issuedAt: string;
  orderNumber?: string;
  orderDate?: string;
};

const offlineDemoDocuments = new Map<string, { snapshot: ProformaDocument; pdf: Buffer }>();
const completedDemoOrders = new Map<string, {
  fingerprint: string;
  result: Promise<Awaited<ReturnType<typeof createOfflineDemoOrderProformaUncached>>>;
}>();

function createNumber(now: Date) {
  return `PF-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(5).toString('hex').toUpperCase()}`;
}

function addValidityDays(date: Date, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function formatAddress(address: string, district: string, city: string, country: string) {
  return [address, district, city, country].filter(Boolean).join('\n');
}

export function createOfflineDemoSnapshot(rawInput: unknown, identity?: OfflineDocumentIdentity): ProformaDocument {
  const parsed = inputSchema.parse(rawInput);
  const now = identity ? new Date(identity.issuedAt) : new Date();
  if (!Number.isFinite(now.getTime())) throw new Error('Proforma tarihi geçerli değil.');
  const number = identity?.number ?? createNumber(now);
  if (!/^PF-\d{8}-[A-F0-9]{10}$/.test(number)) throw new Error('Proforma numarası geçerli değil.');
  const totals = calculateProformaTotals(parsed);

  return {
    version: 1,
    number,
    kind: 'DEMO',
    orderNumber: identity?.orderNumber ?? null,
    orderDate: identity?.orderDate ?? null,
    issuedAt: now.toISOString(),
    validUntil: addValidityDays(now, 15).toISOString(),
    currencyCode: parsed.currencyCode,
    company: {
      companyName: 'Demiray Tedarik',
      subtitle: 'Yapı Malzemeleri ve Profesyonel Çözümler',
      address: 'Düzce, Türkiye',
      phone: '',
      email: '',
      taxOffice: '',
      taxNumber: '',
      logoPath: '/demiray-logo.svg',
      footerNote: 'Bu belge resmî vergi faturası değildir; proforma ve ön bilgilendirme amacıyla hazırlanmıştır.',
    },
    buyer: {
      name: parsed.customerType === 'CORPORATE' && parsed.authorizedPerson
        ? parsed.authorizedPerson
        : parsed.customerName,
      companyName: parsed.companyName,
      email: parsed.billingEmail || parsed.recipientEmail,
      billingEmail: parsed.billingEmail,
      recipientEmail: parsed.recipientEmail,
      phone: parsed.phone,
      taxOffice: parsed.taxOffice,
      taxNumber: parsed.taxNumber,
    },
    billingAddress: formatAddress(parsed.billingAddress, parsed.billingDistrict, parsed.billingCity, parsed.billingCountry),
    deliveryAddress: parsed.deliverySameAsBilling
      ? formatAddress(parsed.billingAddress, parsed.billingDistrict, parsed.billingCity, parsed.billingCountry)
      : formatAddress(parsed.deliveryAddress, parsed.deliveryDistrict, parsed.deliveryCity, parsed.deliveryCountry),
    ...totals,
    deliveryTerms: 'Sipariş adresine teslimat',
    paymentTerms: 'Ödeme koşulları teyit edilecek',
    leadTime: 'Teyit edilecek',
  };
}

export function getOfflineDemoEmailContent(snapshot: ProformaDocument) {
  const filename = `${snapshot.number}.pdf`;
  return {
    recipient: snapshot.buyer.recipientEmail || snapshot.buyer.email,
    subject: `Proforma Invoice ${snapshot.number}`,
    body: [
      `Merhaba ${snapshot.buyer.companyName || snapshot.buyer.name},`,
      '',
      'Demo proforma belgeniz simülasyon eki olarak hazırlanmıştır.',
      `Proforma numarası: ${snapshot.number}`,
      `Ek: ${filename}`,
      '',
      'Bu test gerçek e-posta göndermez.',
    ].join('\n'),
    filename,
  };
}

export async function createOfflineDemoPdf(input: unknown, identity?: OfflineDocumentIdentity) {
  const snapshot = createOfflineDemoSnapshot(input, identity);
  const pdf = await generateProformaPdf(snapshot);
  offlineDemoDocuments.set(snapshot.number, { snapshot, pdf });
  if (offlineDemoDocuments.size > 100) {
    const oldestNumber = offlineDemoDocuments.keys().next().value;
    if (oldestNumber) offlineDemoDocuments.delete(oldestNumber);
  }
  return { snapshot, pdf };
}

export async function simulateOfflineDemoEmail(input: unknown, identity?: OfflineDocumentIdentity) {
  const remembered = identity ? offlineDemoDocuments.get(identity.number) : undefined;
  if (remembered && remembered.snapshot.issuedAt !== identity?.issuedAt) {
    throw new Error('E-posta gönderiminde proforma kimliği eşleşmiyor.');
  }
  const document = remembered ?? await createOfflineDemoPdf(input, identity);
  const { snapshot, pdf } = document;
  if (!snapshot.buyer.recipientEmail) throw new Error('E-posta simülasyonu için sipariş e-posta adresi girin.');
  const content = getOfflineDemoEmailContent(snapshot);
  const result = await getMockProformaEmailAdapter().send({
    ...content,
    attachment: { filename: content.filename, contentType: 'application/pdf', content: pdf },
  });
  return { ...content, simulated: result === 'SIMULATED' };
}

async function createOfflineDemoOrderProformaUncached(input: unknown, idempotencyKey: string) {
  const parsed = inputSchema.parse(input);
  if (!parsed.recipientEmail) throw new Error('Otomatik demo siparişi için sipariş e-posta adresi gereklidir.');
  const now = new Date();
  const orderNumber = `DEMO-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
  const identity: OfflineDocumentIdentity = {
    number: createNumber(now),
    issuedAt: now.toISOString(),
    orderNumber,
    orderDate: now.toISOString(),
  };
  const { snapshot, pdf } = await createOfflineDemoPdf(parsed, identity);
  const content = getOfflineDemoEmailContent(snapshot);
  const sendResult = await getMockProformaEmailAdapter().send({
    ...content,
    attachment: { filename: content.filename, contentType: 'application/pdf', content: pdf },
  });
  return {
    orderNumber,
    number: snapshot.number,
    issuedAt: snapshot.issuedAt,
    snapshot,
    pdf,
    email: { ...content, simulated: sendResult === 'SIMULATED' },
    idempotencyKey,
  };
}

export async function createOfflineDemoOrderProforma(
  input: unknown,
  idempotencyKey: string,
  paymentVerified: boolean,
) {
  if (paymentVerified !== true) {
    throw new Error('Sipariş tamamlanmadı: demo ödeme doğrulamasını onaylayın.');
  }
  const key = z.string().uuid().parse(idempotencyKey);
  const parsed = inputSchema.parse(input);
  const fingerprint = createHash('sha256').update(JSON.stringify(parsed)).digest('hex');
  const existing = completedDemoOrders.get(key);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new Error('Bu demo sipariş anahtarı farklı bilgilerle daha önce kullanıldı.');
    }
    return existing.result;
  }

  const result = createOfflineDemoOrderProformaUncached(parsed, key);
  completedDemoOrders.set(key, { fingerprint, result });
  try {
    return await result;
  } catch (error) {
    completedDemoOrders.delete(key);
    throw error;
  }
}
