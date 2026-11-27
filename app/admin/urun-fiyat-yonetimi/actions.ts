'use server';

import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { importSku, normalizeSku } from '@/lib/catalog-workbook';
import { prisma } from '@/lib/prisma';
import { applyCatalogSkus, CatalogSkuError } from '@/lib/catalog-sku-apply';
import { buildImportPlan, type PlanRow, type PlanAction } from '@/lib/catalog-plan';
import { activeImportRun, finishImportRun, ImportPlanChangedError, importPlanFingerprint, previewRollback, rollbackStep, runImportStep, startImportRun } from '@/lib/catalog-run';
import { applyEurPrices, EurPricingError } from '@/lib/eur-pricing';
import { createCatalogDraftProduct as createDraftProduct, CatalogDraftProductError } from '@/lib/catalog-draft-product';

const importIdSchema = z.string().min(1).max(100);
const runIdSchema = z.string().uuid();

export type ImportPlanResult =
  | { ok: true; totalRows: number; counts: Record<PlanAction, number>; reasons: Record<string, number>; rows: PlanRow[]; fingerprint: string }
  | { ok: false; message: string };

export async function getImportPlan(importId: unknown): Promise<ImportPlanResult> {
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = importIdSchema.safeParse(importId);
  if (!parsed.success) return { ok: false, message: 'Geçerli bir Excel dosyası seçin.' };
  try {
    const result = await buildImportPlan(prisma, parsed.data);
    return { ok: true, totalRows: result.totalRows, counts: result.counts, reasons: result.reasons, rows: result.plan, fingerprint: importPlanFingerprint(result.plan) };
  } catch (error) {
    console.error('Import plan failed:', error);
    return { ok: false, message: 'Analiz oluşturulamadı. Sunucu kayıtlarını kontrol edin.' };
  }
}

export type StepResult = { ok: boolean; message: string; done: number; finished: boolean };

export async function getActiveImportRun(importId: unknown) {
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = importIdSchema.safeParse(importId);
  if (!parsed.success) return { ok: false as const, message: 'Geçerli bir Excel dosyası seçin.' };
  try {
    return { ok: true as const, run: await activeImportRun(prisma, parsed.data) };
  } catch (error) {
    console.error('Import status lookup failed:', error);
    return { ok: false as const, message: 'İşlem durumu okunamadı; yeniden deneyin.' };
  }
}

export async function beginImportRun(importId: unknown, fingerprint: unknown, replaceExistingSku: unknown, mode: unknown = 'both', selectedIds?: unknown): Promise<{ ok: boolean; message: string; runId?: string; actionable?: number }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = importIdSchema.safeParse(importId);
  const selection = selectedIds === undefined ? undefined : z.array(z.string().min(1).max(100)).min(1).max(10000).safeParse(selectedIds);
  if (!parsed.success || typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint) || (mode !== 'both' && mode !== 'sku' && mode !== 'price') || (selection && !selection.success)) return { ok: false, message: 'Geçerli bir önizleme ve satır seçimi oluşturun.' };
  try {
    const { runId, counts } = await startImportRun(prisma, actor.id, parsed.data, fingerprint, replaceExistingSku === true, mode, selection?.success ? selection.data : undefined);
    return { ok: true, message: 'Onaylanan plan kaydedildi.', runId, actionable: counts.sku + counts.sku_and_price + counts.price };
  } catch (error) {
    if (error instanceof ImportPlanChangedError) return { ok: false, message: error.message };
    console.error('Import run start failed:', error);
    return { ok: false, message: 'İşlem başlatılamadı. Hiçbir değişiklik yapılmadı.' };
  }
}

export async function stepImportRun(runId: unknown): Promise<StepResult> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = runIdSchema.safeParse(runId);
  if (!parsed.success) return { ok: false, message: 'Geçersiz işlem kimliği.', done: 0, finished: false };
  const result = await runImportStep(prisma, actor.id, parsed.data);
  if (result.done > 0) revalidatePath('/', 'layout');
  return result;
}

export async function completeImportRun(runId: unknown): Promise<{ ok: boolean; message: string; counts?: Record<string, number>; errors?: string[] }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = runIdSchema.safeParse(runId);
  if (!parsed.success) return { ok: false, message: 'Geçersiz işlem kimliği.' };
  try {
    const result = await finishImportRun(prisma, actor.id, parsed.data);
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Sonuç raporu hazır.', counts: result.counts, errors: result.errors };
  } catch (error) {
    if (error instanceof ImportPlanChangedError) return { ok: false, message: error.message };
    console.error('Import run finish failed:', error);
    return { ok: false, message: 'Sonuç raporu oluşturulamadı.' };
  }
}

export async function getRollbackPreview(runId: unknown): Promise<{ ok: boolean; message: string; revert?: number; skip?: number; sample?: string[] }> {
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = runIdSchema.safeParse(runId);
  if (!parsed.success) return { ok: false, message: 'Geçersiz işlem kimliği.' };
  try {
    const result = await previewRollback(prisma, parsed.data);
    return { ok: true, message: '', revert: result.revert, skip: result.skip, sample: result.items.slice(0, 40).map((item) => `${item.status === 'revert' ? '↩' : '⏭'} ${item.kind === 'price' ? 'EUR' : 'SKU'} · ${item.label}: ${item.from} → ${item.to}${item.reason ? ` — ${item.reason}` : ''}`) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Geri alma önizlemesi oluşturulamadı.' };
  }
}

export async function stepRollback(runId: unknown): Promise<{ ok: boolean; message: string; done: number; remaining: number }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = runIdSchema.safeParse(runId);
  if (!parsed.success) return { ok: false, message: 'Geçersiz işlem kimliği.', done: 0, remaining: -1 };
  const result = await rollbackStep(prisma, actor.id, parsed.data);
  if (result.done > 0) revalidatePath('/', 'layout');
  return result;
}

const rowSchema = z.object({
  id: z.string().min(1),
  updatedAt: z.string().datetime(),
  sku: z.string().trim().max(80),
  name: z.string().trim().max(180),
  categoryId: z.string().max(100),
  target: z.string().max(110),
  price: z.string().trim().max(16),
  status: z.enum(['PENDING', 'REJECTED']),
  manualMatchApproved: z.boolean().optional(),
  manualPriceApproved: z.boolean().optional(),
});

const eurInputSchema = z.object({
  productId: z.string().min(1).max(100),
  variantId: z.string().min(1).max(100).nullable(),
  sku: z.string().min(1).max(80),
  expectedPrice: z.string().max(16).nullable(),
  productUpdatedAt: z.string().datetime(),
  variantPrice: z.number().finite().nullable().optional(),
  variantSalePrice: z.number().finite().nullable().optional(),
  price: z.string().trim().max(16),
  rowId: z.string().min(1).max(100).optional(),
  rowUpdatedAt: z.string().datetime().optional(),
});

const createDraftProductSchema = z.object({
  rowId: z.string().min(1).max(100),
  updatedAt: z.string().datetime(),
  categoryId: z.string().min(1).max(100),
  sku: z.string().trim().min(1).max(80),
  productSku: z.string().trim().max(80),
  name: z.string().trim().min(2).max(180),
  unit: z.string().trim().min(1).max(24),
  variantName: z.string().trim().max(80),
  productPrice: z.string().trim().max(16),
  price: z.string().trim().max(16),
  manualPriceApproved: z.boolean(),
});

export async function createCatalogDraftProduct(input: unknown): Promise<{ ok: boolean; message: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = createDraftProductSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Yeni ürün taslağı alanlarını kontrol edin.' };
  try {
    const result = await createDraftProduct(prisma, actor.id, parsed.data);
    revalidatePath('/admin/urun-fiyat-yonetimi');
    revalidatePath('/');
    return {
      ok: true,
      message: result.reused
        ? 'Bu Excel satırı için pasif ürün taslağı daha önce oluşturulmuş; mevcut eşleşme korundu.'
        : 'Pasif ürün taslağı oluşturuldu ve Excel satırına bağlandı. Görsel eklenmedi; müşteri kataloğunda yayımlanmadı.',
    };
  } catch (error) {
    console.error('Catalog draft product creation failed:', error);
    return { ok: false, message: error instanceof CatalogDraftProductError ? error.message : 'Pasif ürün taslağı oluşturulamadı; hiçbir kayıt kaydedilmedi.' };
  }
}

export async function saveEurPrices(input: unknown, source: unknown): Promise<{ ok: boolean; message: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = z.array(eurInputSchema).min(1).max(100).safeParse(input);
  if (!parsed.success || (source !== 'MANUAL' && source !== 'EXCEL')) return { ok: false, message: 'Fiyat kayıtlarını kontrol edin.' };
  try {
    const result = await applyEurPrices(prisma, actor.id, parsed.data, source);
    revalidatePath('/', 'layout');
    return { ok: true, message: `${result.updated} EUR fiyatı kaydedildi${result.batchId ? ` · İşlem: ${result.batchId}` : ' · Değişiklik yok'}.` };
  } catch (error) {
    console.error('EUR price update failed:', error);
    return { ok: false, message: error instanceof EurPricingError ? error.message : 'İşlem tamamlanamadı; hiçbir fiyat kaydedilmedi. Sunucu kayıtlarını kontrol edin.' };
  }
}

export async function assignCatalogSkus(input: unknown): Promise<{ ok: boolean; message: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = z.array(z.object({ id: z.string().min(1), updatedAt: z.string().datetime() })).min(1).max(100).safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Geçerli taslak kayıtları seçin.' };
  try {
    const result = await applyCatalogSkus(prisma, actor.id, parsed.data);
    revalidatePath('/', 'layout');
    return { ok: true, message: `${result.updated} SKU atandı. Fiyatlar değiştirilmedi.` };
  } catch (error) {
    console.error('Catalog SKU assignment failed:', error);
    return { ok: false, message: error instanceof CatalogSkuError ? error.message : 'SKU atanamadı; kayıtları ve olası çakışmaları kontrol edin.' };
  }
}

export async function saveCatalogDraft(input: unknown): Promise<{ ok: boolean; message: string }> {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const parsed = rowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Kayıt alanlarını kontrol edin.' };
  const data = parsed.data;
  const priceText = data.price.replace(',', '.');
  if (priceText && !/^\d{1,9}(?:\.\d{1,2})?$/.test(priceText)) {
    return { ok: false, message: 'EUR fiyatını en fazla iki ondalık basamakla girin.' };
  }
  const price = priceText ? new Prisma.Decimal(priceText) : null;
  if (price && (price.lte(0) || price.gt(100000000))) {
    return { ok: false, message: 'EUR fiyatı sıfırdan büyük ve 100.000.000 değerinden küçük veya eşit olmalıdır.' };
  }
  if (data.target && !/^[pv]:[^:]+$/.test(data.target)) return { ok: false, message: 'Ürün eşleşmesi geçersiz.' };
  if (data.manualPriceApproved && (!price || !data.target || data.status !== 'PENDING')) {
    return { ok: false, message: 'Elle fiyat onayı için pozitif EUR fiyatı ve bekleyen bir ürün eşleşmesi gereklidir.' };
  }
  try {
    const outcome = await prisma.$transaction(async (transaction) => {
      const current = await transaction.catalogImportRow.findUnique({ where: { id: data.id } });
      if (!current) return { ok: false, message: 'Kayıt bulunamadı.' };
      if (current.updatedAt.toISOString() !== data.updatedAt) return { ok: false, message: 'Kayıt başka bir işlemle değiştirildi; sayfayı yenileyin.' };
      if (data.categoryId && !(await transaction.category.findFirst({ where: { id: data.categoryId, isActive: true }, select: { id: true } }))) {
        return { ok: false, message: 'Seçilen kategori bulunamadı veya pasif.' };
      }
      let productId: string | null = null;
      let variantId: string | null = null;
      if (data.target) {
        const [type, id] = data.target.split(':');
        if (type === 'p') {
          const product = await transaction.product.findUnique({ where: { id }, select: { id: true } });
          if (!product) return { ok: false, message: 'Seçilen ürün bulunamadı.' };
          productId = product.id;
        } else {
          const variant = await transaction.productVariant.findUnique({ where: { id }, select: { id: true, productId: true } });
          if (!variant) return { ok: false, message: 'Seçilen varyant bulunamadı.' };
          productId = variant.productId;
          variantId = variant.id;
        }
      }
      const changed = await transaction.catalogImportRow.updateMany({
        where: { id: current.id, updatedAt: current.updatedAt },
        data: {
          sku: data.sku,
          normalizedSku: normalizeSku(importSku(data.sku)),
          name: data.name,
          categoryId: data.categoryId || null,
          eurPrice: price,
          matchProductId: productId,
          matchVariantId: variantId,
          status: data.status,
        },
      });
      if (changed.count !== 1) return { ok: false, message: 'Kayıt başka bir işlemle değiştirildi; sayfayı yenileyin.' };
      await transaction.auditLog.create({
        data: {
          userId: actor.id,
          action: 'catalog_import_draft_updated',
          entity: 'CatalogImportRow',
          entityId: current.id,
          metadata: JSON.stringify({
            importId: current.importId,
            manualMatchApproved: data.manualMatchApproved === true && Boolean(productId) && data.status === 'PENDING',
            manualPriceApproved: data.manualPriceApproved === true,
            before: { sku: current.sku, name: current.name, price: current.eurPrice?.toString() ?? null, categoryId: current.categoryId, productId: current.matchProductId, variantId: current.matchVariantId, status: current.status },
            after: { sku: data.sku, name: data.name, price: price?.toString() ?? null, categoryId: data.categoryId || null, productId, variantId, status: data.status },
          }),
        },
      });
      return { ok: true, message: 'Taslak kaydedildi. Ürün veya satış fiyatı değiştirilmedi.' };
    });
    if (outcome.ok) revalidatePath('/admin/urun-fiyat-yonetimi');
    return outcome;
  } catch (error) {
    console.error('Catalog import draft update failed:', error);
    return { ok: false, message: 'Taslak kaydedilemedi. Sunucu kayıtlarını kontrol edin.' };
  }
}
