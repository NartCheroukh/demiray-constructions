import { randomBytes } from 'node:crypto';
import { Prisma, ProformaEmailStatus, ProformaKind, type Order, type OrderStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getProformaEmailAdapter } from '@/lib/proforma-email';
import { calculateProformaTotals } from '@/lib/proforma-calculations';
import { getSiteContactSettings } from '@/lib/site-settings';
import { generateProformaPdf } from '@/lib/proforma-pdf';

const addressSchema = z.string().trim().max(1200);
const emailSchema = z.union([z.literal(''), z.string().trim().email().max(254)]);

export const proformaCompanySchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(180),
  address: addressSchema,
  phone: z.string().trim().max(50),
  email: emailSchema,
  taxOffice: z.string().trim().max(100),
  taxNumber: z.string().trim().max(50),
  logoPath: z.string().trim().min(1).max(200).refine(
    (value) => value.startsWith('/') && !value.split('/').includes('..') && /^\/[A-Za-z0-9._/-]+$/.test(value),
    'Logo yolu public klasöründeki yerel bir dosya olmalıdır.',
  ),
  footerNote: z.string().trim().max(600),
});

export type ProformaCompanySettings = z.infer<typeof proformaCompanySchema>;

const lineItemSchema = z.object({
  name: z.string().trim().min(1).max(180),
  sku: z.string().trim().max(80),
  variant: z.string().trim().max(120),
  quantity: z.number().int().min(1).max(100_000),
  unit: z.string().trim().min(1).max(30),
  unitPrice: z.number().finite().min(0).max(1_000_000_000),
  vatRate: z.number().finite().min(0).max(100).nullable(),
  subtotal: z.number().finite().min(0),
  taxAmount: z.number().finite().min(0),
});

const documentSchema = z.object({
  version: z.literal(1),
  number: z.string().min(1).max(50),
  kind: z.nativeEnum(ProformaKind),
  creationMode: z.enum(['AUTOMATIC', 'MANUAL']).optional(),
  orderNumber: z.string().max(50).nullable(),
  orderDate: z.string().datetime().nullable(),
  issuedAt: z.string().datetime(),
  validUntil: z.string().datetime(),
  currencyCode: z.enum(['TRY', 'EUR', 'USD', 'GBP']),
  company: proformaCompanySchema,
  buyer: z.object({
    name: z.string().trim().min(1).max(180),
    companyName: z.string().trim().max(180),
    email: emailSchema,
    billingEmail: emailSchema.optional(),
    recipientEmail: emailSchema.optional(),
    phone: z.string().trim().max(50),
    taxOffice: z.string().trim().max(100),
    taxNumber: z.string().trim().max(50),
  }),
  billingAddress: addressSchema,
  deliveryAddress: addressSchema,
  items: z.array(lineItemSchema).min(1).max(100),
  subtotal: z.number().finite().min(0),
  discountAmount: z.number().finite().min(0),
  taxAmount: z.number().finite().min(0),
  shippingAmount: z.number().finite().min(0),
  total: z.number().finite().min(0),
  deliveryTerms: z.string().max(100),
  paymentTerms: z.string().max(100),
  leadTime: z.string().max(100),
});

export type ProformaDocument = z.infer<typeof documentSchema>;

const demoInputSchema = z.object({
  customerName: z.string().trim().min(1).max(180),
  companyName: z.string().trim().max(180),
  email: emailSchema,
  phone: z.string().trim().max(50),
  taxOffice: z.string().trim().max(100),
  taxNumber: z.string().trim().max(50),
  billingAddress: addressSchema.min(1),
  deliveryAddress: addressSchema.min(1),
  currencyCode: z.enum(['TRY', 'EUR', 'USD', 'GBP']),
  discountAmount: z.number().finite().min(0).max(1_000_000_000),
  shippingAmount: z.number().finite().min(0).max(1_000_000_000),
  items: z.array(lineItemSchema.omit({ subtotal: true, taxAmount: true })).min(1).max(100),
});

export type DemoProformaInput = z.infer<typeof demoInputSchema>;

const companySettingKey = 'proforma_company';
const payableOrderStatuses: OrderStatus[] = ['ODENDI', 'HAZIRLANIYOR', 'KARGOYA_VERILDI', 'TESLIM_EDILDI'];

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function createProformaNumber(now: Date) {
  const date = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `PF-${date}-${randomBytes(5).toString('hex').toUpperCase()}`;
}

function addValidityDays(date: Date, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function parseAddressSnapshot(value: string | null) {
  if (!value) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    console.error('Sipariş adresi proforma oluşturulurken okunamadı.', error);
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function addressText(address: Record<string, string>) {
  return [
    address.addressLine1,
    address.addressLine2,
    address.neighborhood,
    address.district,
    address.city,
    address.postalCode,
    address.country,
  ].filter(Boolean).join('\n');
}

export async function getProformaCompanySettings(): Promise<ProformaCompanySettings> {
  const stored = await prisma.siteSetting.findUnique({ where: { key: companySettingKey }, select: { value: true } });
  if (stored) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(stored.value);
    } catch (error) {
      console.error('Proforma şirket ayarı geçerli JSON içermiyor.', error);
      throw new Error('Proforma şirket ayarları okunamadı. Yönetim panelinden ayarları yeniden kaydedin.');
    }
    const result = proformaCompanySchema.safeParse(parsed);
    if (!result.success) throw new Error('Proforma şirket ayarları beklenen biçimde değil. Yönetim panelinden ayarları yeniden kaydedin.');
    return result.data;
  }

  const site = await getSiteContactSettings();
  return proformaCompanySchema.parse({
    companyName: site.companyName || site.brandName || 'Demiray Tedarik',
    subtitle: site.brandSubtitle,
    address: site.offices[0]?.address ?? '',
    phone: site.phones.find(Boolean) ?? '',
    email: site.emails.find(Boolean) ?? '',
    taxOffice: '',
    taxNumber: '',
    logoPath: '/demiray-logo.svg',
    footerNote: 'Bu belge resmî vergi faturası değildir; proforma ve ön bilgilendirme amacıyla hazırlanmıştır.',
  });
}

export async function saveProformaCompanySettings(settings: ProformaCompanySettings, actorId: string) {
  await prisma.$transaction([
    prisma.siteSetting.upsert({
      where: { key: companySettingKey },
      create: { key: companySettingKey, value: JSON.stringify(settings) },
      update: { value: JSON.stringify(settings) },
    }),
    prisma.auditLog.create({
      data: {
        userId: actorId,
        action: 'proforma_settings_updated',
        entity: 'SiteSetting',
        entityId: companySettingKey,
      },
    }),
  ]);
}

function getSnapshotJson(snapshot: ProformaDocument) {
  const parsed = documentSchema.safeParse(snapshot);
  if (!parsed.success) throw new Error('Proforma belge verileri geçerli değil.');
  return JSON.stringify(parsed.data);
}

async function createStoredProforma(snapshot: ProformaDocument, actorId: string, orderId?: string) {
  const pdfBytes = await generateProformaPdf(snapshot);
  const data = {
    number: snapshot.number,
    kind: snapshot.kind,
    orderId: orderId ?? null,
    createdById: actorId,
    currencyCode: snapshot.currencyCode,
    subtotal: snapshot.subtotal,
    discountAmount: snapshot.discountAmount,
    taxAmount: snapshot.taxAmount,
    shippingAmount: snapshot.shippingAmount,
    total: snapshot.total,
    snapshotJson: getSnapshotJson(snapshot),
    pdfBytes,
  };

  if (orderId) {
    return prisma.$transaction(async (transaction) => {
      const proforma = await transaction.proforma.create({ data });
      await transaction.proformaEmailLog.create({
        data: {
          proformaId: proforma.id,
          status: ProformaEmailStatus.DISABLED,
          recipient: snapshot.buyer.recipientEmail || snapshot.buyer.email,
          subject: `Proforma Invoice ${snapshot.number}`,
          body: 'Gerçek siparişlerde otomatik e-posta gönderimi devre dışıdır. E-posta sağlayıcısı yapılandırılmadı.',
        },
      });
      await transaction.auditLog.create({
        data: {
          userId: actorId,
          action: 'proforma_created_for_order',
          entity: 'Proforma',
          entityId: proforma.id,
          metadata: JSON.stringify({ number: proforma.number, orderId }),
        },
      });
      return proforma;
    });
  }

  return prisma.$transaction(async (transaction) => {
    const proforma = await transaction.proforma.create({ data });
    await transaction.auditLog.create({
      data: {
        userId: actorId,
        action: 'demo_proforma_created',
        entity: 'Proforma',
        entityId: proforma.id,
        metadata: JSON.stringify({ number: proforma.number }),
      },
    });
    return proforma;
  });
}

export async function createDemoProforma(rawInput: unknown, actorId: string) {
  const parsed = demoInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Demo proforma bilgilerini kontrol edin.');
  const input = parsed.data;
  const now = new Date();
  const totals = calculateProformaTotals(input);
  const snapshot = documentSchema.parse({
    version: 1,
    number: createProformaNumber(now),
    kind: ProformaKind.DEMO,
    creationMode: 'MANUAL',
    orderNumber: null,
    orderDate: null,
    issuedAt: now.toISOString(),
    validUntil: addValidityDays(now, 15).toISOString(),
    currencyCode: input.currencyCode,
    company: await getProformaCompanySettings(),
    buyer: {
      name: input.customerName,
      companyName: input.companyName,
      email: input.email,
      phone: input.phone,
      taxOffice: input.taxOffice,
      taxNumber: input.taxNumber,
    },
    billingAddress: input.billingAddress,
    deliveryAddress: input.deliveryAddress,
    ...totals,
    deliveryTerms: 'Sipariş adresine teslimat',
    paymentTerms: 'Ödeme koşulları teyit edilecek',
    leadTime: 'Teyit edilecek',
  });
  return createStoredProforma(snapshot, actorId);
}

export function buildOrderDocument(
  order: Prisma.OrderGetPayload<{ include: { user: true; items: true } }>,
  company: ProformaCompanySettings,
  creationMode: 'AUTOMATIC' | 'MANUAL',
) {
  const billing = parseAddressSnapshot(order.billingAddressJson);
  const delivery = parseAddressSnapshot(order.deliveryAddressJson);
  const now = new Date();
  const customer = parseAddressSnapshot(order.customerSnapshotJson);
  const fullName = [billing.firstName, billing.lastName].filter(Boolean).join(' ')
    || billing.name
    || [customer.firstName, customer.lastName].filter(Boolean).join(' ')
    || customer.name
    || order.user?.name
    || [order.user?.firstName, order.user?.lastName].filter(Boolean).join(' ')
    || 'Sipariş müşterisi';
  const orderItems = order.items.map((item) => ({
    name: item.name,
    sku: item.sku ?? '',
    variant: item.variantSnapshot ?? '',
    quantity: item.quantity,
    unit: item.unitSnapshot ?? 'adet',
    unitPrice: roundMoney(item.price),
    vatRate: item.vatRateSnapshot ?? null,
    subtotal: roundMoney(item.subtotal),
    taxAmount: 0,
  }));
  const itemSubtotals = orderItems.map(({ subtotal }) => Math.round(subtotal * 100));
  const itemSubtotalTotal = itemSubtotals.reduce((sum, amount) => sum + amount, 0);
  let allocatedTax = 0;
  const items = orderItems.map((item, index) => {
    const taxCents = index === orderItems.length - 1
      ? Math.round(order.taxAmount * 100) - allocatedTax
      : itemSubtotalTotal === 0 ? 0 : Math.round(Math.round(order.taxAmount * 100) * itemSubtotals[index] / itemSubtotalTotal);
    allocatedTax += taxCents;
    return { ...item, taxAmount: taxCents / 100 };
  });

  return documentSchema.parse({
    version: 1,
    number: createProformaNumber(now),
    kind: ProformaKind.ORDER,
    creationMode,
    orderNumber: order.orderNumber,
    orderDate: order.createdAt.toISOString(),
    issuedAt: now.toISOString(),
    validUntil: addValidityDays(now, 15).toISOString(),
    currencyCode: order.currencyCode,
    company,
    buyer: {
      name: fullName,
      companyName: billing.company ?? billing.companyName ?? customer.companyName ?? order.user?.companyName ?? '',
      email: billing.email ?? customer.email ?? order.user?.email ?? '',
      phone: billing.phone ?? customer.phone ?? order.user?.phone ?? '',
      taxOffice: billing.taxOffice ?? customer.taxOffice ?? '',
      taxNumber: billing.taxNumber ?? customer.taxNumber ?? '',
    },
    billingAddress: addressText(billing),
    deliveryAddress: addressText(delivery),
    items,
    subtotal: roundMoney(order.subtotal),
    discountAmount: roundMoney(order.discountAmount),
    taxAmount: roundMoney(order.taxAmount),
    shippingAmount: roundMoney(order.shippingAmount),
    total: roundMoney(order.total),
    deliveryTerms: 'Siparişte belirtilen teslimat adresi',
    paymentTerms: 'Sipariş ödeme kaydı',
    leadTime: 'Sipariş durumuna göre',
  });
}

export async function createOrderProforma(
  orderId: string,
  actorId: string,
  creationMode: 'AUTOMATIC' | 'MANUAL' = 'MANUAL',
) {
  const existing = await prisma.proforma.findUnique({ where: { orderId } });
  if (existing) return existing;
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { user: true, items: true },
  });
  if (!order) throw new Error('Sipariş bulunamadı.');
  if (!payableOrderStatuses.includes(order.status)) {
    throw new Error('Proforma yalnızca ödenmiş ve onaylanmış siparişler için oluşturulabilir.');
  }
  if (order.items.length === 0) throw new Error('Ürünü olmayan sipariş için proforma oluşturulamaz.');

  const snapshot = buildOrderDocument(order, await getProformaCompanySettings(), creationMode);
  try {
    return await createStoredProforma(snapshot, actorId, order.id);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrent = await prisma.proforma.findUnique({ where: { orderId: order.id } });
      if (concurrent) return concurrent;
    }
    throw error;
  }
}

export async function getProformaDocument(snapshotJson: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(snapshotJson);
  } catch (error) {
    console.error('Proforma belge anlık görüntüsü okunamadı.', error);
    throw new Error('Proforma belge verileri okunamadı.');
  }
  const result = documentSchema.safeParse(parsed);
  if (!result.success) throw new Error('Proforma belge verileri beklenen biçimde değil.');
  return result.data;
}

export function getProformaEmailContent(snapshot: ProformaDocument) {
  const filename = `${snapshot.number}.pdf`;
  return {
    recipient: snapshot.buyer.email,
    subject: `Proforma Invoice ${snapshot.number}`,
    body: [
      `Merhaba ${snapshot.buyer.companyName || snapshot.buyer.name},`,
      '',
      `${snapshot.orderNumber ? `${snapshot.orderNumber} siparişi için ` : ''}proforma belgeniz ekte sunulmuştur.`,
      `Proforma numarası: ${snapshot.number}`,
      `Genel toplam: ${new Intl.NumberFormat('tr-TR', { style: 'currency', currency: snapshot.currencyCode }).format(snapshot.total)}`,
      `Ek: ${filename}`,
      '',
      'Bu belge resmî vergi faturası değildir.',
    ].join('\n'),
    filename,
  };
}

export async function recordProformaEmail(proformaId: string, status: ProformaEmailStatus, actorId: string) {
  const proforma = await prisma.proforma.findUnique({ where: { id: proformaId }, select: { id: true, kind: true, snapshotJson: true } });
  if (!proforma) throw new Error('Proforma bulunamadı.');
  if (status === ProformaEmailStatus.SIMULATED && (proforma.kind !== ProformaKind.DEMO || getProformaEmailMode() !== 'DEMO')) {
    throw new Error('E-posta simülasyonu yalnızca DEMO modundaki demo proformalarda kullanılabilir.');
  }
  const snapshot = await getProformaDocument(proforma.snapshotJson);
  const content = getProformaEmailContent(snapshot);
  await prisma.$transaction([
    prisma.proformaEmailLog.create({
      data: {
        proformaId: proforma.id,
        status,
        recipient: content.recipient,
        subject: content.subject,
        body: content.body,
      },
    }),
    prisma.auditLog.create({
      data: {
        userId: actorId,
        action: status === ProformaEmailStatus.SIMULATED
          ? 'proforma_email_simulated'
          : status === ProformaEmailStatus.DISABLED
            ? 'proforma_email_disabled'
            : status === ProformaEmailStatus.FAILED
              ? 'proforma_email_failed'
              : 'proforma_email_previewed',
        entity: 'Proforma',
        entityId: proforma.id,
        metadata: JSON.stringify({ status }),
      },
    }),
  ]);
  return content;
}

export async function simulateProformaEmail(proformaId: string, actorId: string) {
  const proforma = await prisma.proforma.findUnique({
    where: { id: proformaId },
    select: { kind: true, snapshotJson: true, pdfBytes: true },
  });
  if (!proforma) throw new Error('Proforma bulunamadı.');
  const adapter = getProformaEmailAdapter();
  const status = proforma.kind === ProformaKind.DEMO && adapter.mode === 'DEMO'
    ? ProformaEmailStatus.SIMULATED
    : ProformaEmailStatus.DISABLED;
  if (status === ProformaEmailStatus.SIMULATED) {
    const snapshot = await getProformaDocument(proforma.snapshotJson);
    const content = getProformaEmailContent(snapshot);
    try {
      await adapter.send({
        recipient: content.recipient,
        subject: content.subject,
        body: content.body,
        attachment: { filename: content.filename, contentType: 'application/pdf', content: Buffer.from(proforma.pdfBytes) },
      });
    } catch (error) {
      console.error(`Proforma ${proformaId} demo e-posta simülasyonu başarısız oldu.`, error);
      await recordProformaEmail(proformaId, ProformaEmailStatus.FAILED, actorId);
      throw new Error('Demo e-posta simülasyonu başarısız oldu.');
    }
  }
  await recordProformaEmail(proformaId, status, actorId);
  return status;
}

export function getProformaEmailMode(): 'DEMO' | 'LIVE' {
  return getProformaEmailAdapter().mode;
}

export function orderCanHaveProforma(order: Pick<Order, 'status'>) {
  return payableOrderStatuses.includes(order.status);
}
