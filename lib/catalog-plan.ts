import type { Prisma, PrismaClient } from '@prisma/client';
import { catalogVersions, EUR_SKIP_LABELS, loadEurRowData, selectReadyEurRowsFromData } from './catalog-bulk';
import { HELD_REASON_LABELS, suggestSkuAssignments } from './catalog-suggestions';
import { PRICE_BLOCKING_ISSUES, ISSUE, categoriesCompatible, importSku, normalizeName, normalizeSku } from './catalog-workbook';
import { hasVerifiedWorkbookSource } from './eur-pricing';
import { createIdentityIndex, hasApprovedManualPrice, resolveApprovedIdentity } from './catalog-identity';
import { getWorkbookBrandNames, splitCatalogBrandNames } from './catalog-brands';

type Db = PrismaClient | Prisma.TransactionClient;

export type PlanAction = 'sku_and_price' | 'sku' | 'price' | 'unchanged' | 'review' | 'new';

export type PlanRow = {
  rowId: string;
  rowNumber: number;
  sheet: string;
  excelRow: number;
  sku: string;
  name: string;
  category: string;
  action: PlanAction;
  reasonCode: string;
  reason: string;
  detail: string;
  conflicts: string[];
  target: string;
  productId: string;
  variantId: string;
  skuOld: string;
  skuNew: string;
  skuProposed: string;
  eurOld: string;
  eurNew: string;
  brandOld: string;
  brandNew: string;
  productVersion: string;
  variantVersion: string;
  rowVersion: string;
  matchType: string;
  matchScore: number | null;
  matchReasons: string;
  canApplySku: boolean;
  canApplyPrice: boolean;
  issues: string[];
};

export const ACTION_LABELS: Record<PlanAction, string> = {
  sku_and_price: 'SKU ata + EUR fiyatı yaz',
  sku: 'SKU ata',
  price: 'EUR fiyatı yaz',
  unchanged: 'Değişmeyecek',
  review: 'İnceleme gerekli (değişmeyecek)',
  new: 'Güvenilir eşleşme bulunamadı (eklenmeyecek)',
};

export const ACTIONABLE: readonly PlanAction[] = ['sku_and_price', 'sku', 'price'];

const REVIEW_LABELS: Record<string, string> = {
  rejected: 'Kullanıcı tarafından reddedildi',
  sku_conflict: 'SKU katalogda başka bir kayıtta kullanılıyor',
  sku_multi_owner: 'SKU katalogda birden fazla kayıtta kullanılıyor',
  manual_match_pending: 'Elle eşleştirilmiş kayıt; SKU ataması manuel onay gerektirir',
  ...HELD_REASON_LABELS,
  ...EUR_SKIP_LABELS,
};

// Price problems block the price, but not a separately validated SKU assignment.
const HARD_PRICE_ISSUES = PRICE_BLOCKING_ISSUES.filter((issue) => issue !== ISSUE.missingPrice);
const hasHardPriceIssue = (issues: unknown) => Array.isArray(issues) && issues.some((issue) => typeof issue === 'string' && HARD_PRICE_ISSUES.some((hard) => issue.startsWith(hard)));

export async function buildImportPlan(db: Db, importId: string) {
  const [data, versions] = await Promise.all([
    loadEurRowData(db, importId),
    catalogVersions(db, importId),
  ]);
  const { rows, products, approvals } = data;
  const identities = createIdentityIndex(products);
  const identityByRow = new Map(rows.map((row) => [row.id, resolveApprovedIdentity(row, identities, approvals.get(row.id))]));
  const suggestions = suggestSkuAssignments(rows, products);
  const ready = selectReadyEurRowsFromData(data, identities, identityByRow);
  const heldById = new Map(suggestions.held.map((item) => [item.rowId, item.reason]));
  const readyById = new Map(ready.ready.map((item) => [item.rowId, item]));
  const skippedById = new Map(ready.skipped.map((item) => [item.rowId, item.reason]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const byName = new Map<string, typeof products>();
  const owners = new Map<string, Array<{ label: string; target: string }>>();
  const own = (sku: string | null, label: string, target: string) => { if (sku) owners.set(normalizeSku(sku), [...(owners.get(normalizeSku(sku)) ?? []), { label, target }]); };
  for (const product of products) {
    byName.set(normalizeName(product.name), [...(byName.get(normalizeName(product.name)) ?? []), product]);
    own(product.sku, `Ürün: ${product.name} · SKU ${product.sku}`, `p:${product.id}`);
    for (const variant of product.variants) own(variant.sku, `Varyant: ${product.name} · ${variant.name} · SKU ${variant.sku}`, `v:${variant.id}`);
  }
  const targetCounts = new Map<string, number>();
  const skuCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.status !== 'PENDING') continue;
    const identity = identityByRow.get(row.id);
    if (identity) {
      const target = identity.variantId ? `v:${identity.variantId}` : `p:${identity.productId}`;
      targetCounts.set(target, (targetCounts.get(target) ?? 0) + 1);
    }
    if (row.normalizedSku) skuCounts.set(row.normalizedSku, (skuCounts.get(row.normalizedSku) ?? 0) + 1);
  }
  const categoryName = (product: (typeof products)[number]) => [product.category?.parent?.name, product.category?.name].filter(Boolean).join(' / ') || 'Kategorisiz';
  const describe = (product: (typeof products)[number]) => `${product.name} · SKU ${product.sku} · ${categoryName(product)}`;
  const categoryDetail = (row: (typeof rows)[number], product: (typeof products)[number]) =>
    `Excel kategorisi: ${[row.categoryLabel, row.generalName].filter(Boolean).join(' / ') || 'belirtilmemiş'}; katalog kategorisi: ${categoryName(product)}.`;

  const plan: PlanRow[] = rows.map((row) => {
    const identity = identityByRow.get(row.id);
    const marker = Array.isArray(row.source) ? row.source[row.source.length - 1] : null;
    const metadata = marker && typeof marker === 'object' && !Array.isArray(marker) ? marker : null;
    const base: PlanRow = {
      rowId: row.id, rowNumber: row.rowNumber, sheet: typeof metadata?.sheet === 'string' ? metadata.sheet : '', excelRow: typeof metadata?.excelRow === 'number' ? metadata.excelRow : row.rowNumber, sku: row.sku, name: row.name, category: [row.generalName, row.categoryLabel].filter(Boolean).join(' / '),
      action: 'unchanged', reasonCode: '', reason: '', detail: '', conflicts: [], target: '', productId: '', variantId: '', skuOld: '', skuNew: '', skuProposed: importSku(row.sku),       eurOld: '', eurNew: row.eurPrice?.toFixed(2) ?? '', brandOld: '', brandNew: splitCatalogBrandNames(getWorkbookBrandNames(row.source))[0] ?? '', productVersion: '', variantVersion: '', rowVersion: versions.rows.get(row.id) ?? '',
      matchType: identity?.matchType ?? '', matchScore: identity?.score ?? null, matchReasons: identity?.reason ?? '', canApplySku: false, canApplyPrice: false,
      issues: Array.isArray(row.issues) ? row.issues.filter((issue): issue is string => typeof issue === 'string') : [],
    };
    const result = (action: PlanAction, code = '', detail = '', extra: Partial<PlanRow> = {}): PlanRow => ({ ...base, ...extra, productVersion: versions.products.get(extra.productId ?? '') ?? '', variantVersion: versions.variants.get(extra.variantId ?? '') ?? '', action, canApplySku: action === 'sku' || action === 'sku_and_price', canApplyPrice: action === 'price' || action === 'sku_and_price', reasonCode: code, reason: code ? (REVIEW_LABELS[code] ?? code) : '', detail });
    if (row.status !== 'PENDING') return result('unchanged', 'rejected');
    if (!hasVerifiedWorkbookSource(row.source)) return result('review', 'source_mismatch', 'Bu eski taslak güncel doğrulamadan geçmedi; dosyayı yeniden yükleyin.');
    const stored = row.matchProductId ? productById.get(row.matchProductId) : undefined;
    if (stored) {
      const variant = row.matchVariantId ? stored.variants.find((item) => item.id === row.matchVariantId) : null;
      const target = variant ? `Varyant: ${stored.name} · ${variant.name}` : `Ürün: ${stored.name}`;
      const currentSku = variant ? variant.sku : stored.sku;
      const eurOld = (variant ? variant.eurSalePrice : stored.eurSalePrice)?.toFixed(2) ?? '';
      const sourceBrand = splitCatalogBrandNames(getWorkbookBrandNames(row.source))[0] ?? '';
      const info = { target, productId: stored.id, variantId: variant?.id ?? '', skuOld: currentSku ?? '', skuNew: currentSku ?? '', eurOld, brandOld: stored.brand?.name ?? '', brandNew: sourceBrand };
      if (!identity) return result('review', 'no_match', 'Ürün kimliği güvenilir biçimde doğrulanamadı.', info);
      const next = readyById.get(row.id);
      const manualPrice = hasApprovedManualPrice(row, approvals.get(row.id));
      const proposedSku = importSku(row.sku);
      const targetKey = variant ? `v:${variant.id}` : `p:${stored.id}`;
      const others = (owners.get(row.normalizedSku) ?? []).filter((owner) => owner.target !== targetKey);
      const invalidSku = !proposedSku || row.normalizedSku !== normalizeSku(proposedSku) ||
        (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku)) ||
        (skuCounts.get(row.normalizedSku) ?? 0) > 1;
      const sharedTarget = (targetCounts.get(targetKey) ?? 0) > 1;
      const needsSku = Boolean(proposedSku) && normalizeSku(currentSku ?? '') !== row.normalizedSku;
      if (needsSku && !invalidSku && !others.length && !sharedTarget) {
        const detail = manualPrice && next ? 'EUR fiyatı yönetici tarafından manuel doğrulandı.' : hasHardPriceIssue(row.issues) ? (row.issues as string[]).join(' | ') : '';
        return result(next ? 'sku_and_price' : 'sku', '', detail, { ...info, skuNew: proposedSku, eurNew: next?.price ?? row.eurPrice?.toFixed(2) ?? '', conflicts: [] });
      }
      if (next) {
        const detail = (needsSku || !proposedSku) && (invalidSku || others.length || sharedTarget)
          ? 'Excel SKU geçersiz, çakışmalı veya hedef paylaşılıyor; yalnızca fiyat uygulanır.'
          : manualPrice ? 'EUR fiyatı yönetici tarafından manuel doğrulandı.' : categoriesCompatible([row.categoryLabel, row.generalName], stored.category) ? '' : categoryDetail(row, stored);
        return result('price', '', detail, { ...info, eurNew: next.price, conflicts: others.map((item) => item.label) });
      }
      if (!manualPrice && hasHardPriceIssue(row.issues)) return result('review', 'price_issue', (row.issues as string[]).join(' | '), info);
      if (needsSku && (invalidSku || others.length || sharedTarget)) return result('review', others.length ? 'sku_conflict' : sharedTarget ? 'shared_target' : 'invalid_sku', 'SKU uygulanmadı; mevcut kod korunur.', { ...info, conflicts: others.map((item) => item.label) });
      const skip = skippedById.get(row.id);
      if (skip === 'unchanged') return result('unchanged', 'unchanged', 'EUR fiyatı zaten Excel ile aynı.', info);
      if (skip === 'no_price') return result('unchanged', 'no_price', 'Excel’de fiyat yok; mevcut fiyat korunur.', info);
      if (skip === 'category_mismatch') return result('review', skip, categoryDetail(row, stored), info);
      return result('review', skip ?? 'no_match', `Mevcut kayıt: ${target}`, info);
    }

    if (!row.name.trim()) return result('review', 'name_missing');
    if (!row.sku.trim()) return result('review', 'invalid_sku', 'Excel ürün kodu eksik.');
    const existing = owners.get(row.normalizedSku) ?? [];
    if (existing.length) {
      return result('review', existing.length > 1 ? 'sku_multi_owner' : 'sku_conflict', existing.length > 1 ? 'SKU birden fazla kayıtta kullanılıyor.' : 'Bu SKU zaten bir katalog kaydına ait ve ad uyuşmuyor.', { conflicts: existing.map((item) => item.label) });
    }
    const held = heldById.get(row.id) ?? 'no_name_match';
    if (held === 'no_name_match') return result('new', 'no_name_match', 'Katalogda güvenilir bir ürün veya varyant eşleşmesi bulunamadı; yeni ürün eklenmez.');
    const same = byName.get(normalizeName(row.name)) ?? [];
    const detail = held === 'category_mismatch' && same.length === 1
      ? categoryDetail(row, same[0])
      : held === 'duplicate_in_file' ? 'Dosyada yinelenen SKU.' : same.length ? `Aynı adlı katalog kayıtları: ${same.slice(0, 5).map(describe).join(' ‖ ')}` : '';
    return result('review', held, detail, { conflicts: same.slice(0, 5).map(describe) });
  });

  const counts: Record<PlanAction, number> = { sku_and_price: 0, sku: 0, price: 0, unchanged: 0, review: 0, new: 0 };
  for (const row of plan) counts[row.action] += 1;
  const reasons: Record<string, number> = {};
  for (const row of plan) if (row.reasonCode && (row.action === 'review' || row.action === 'new')) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1;
  return { plan, counts, reasons, totalRows: rows.length };
}

export const PLAN_COLUMNS = ['sheet', 'excel_row', 'sku', 'name', 'category', 'action', 'reason', 'detail', 'issues', 'conflicts', 'catalog_record', 'match_type', 'match_score', 'match_reasons', 'sku_apply', 'price_apply', 'sku_before', 'sku_proposed', 'sku_after', 'eur_before', 'eur_after'] as const;

export function planToCsvRows(plan: PlanRow[]) {
  return plan.map((row) => ({
    sheet: row.sheet, excel_row: String(row.excelRow), sku: row.sku, name: row.name, category: row.category, action: ACTION_LABELS[row.action], reason: row.reason, detail: row.detail,
    issues: row.issues.join(' ‖ '), conflicts: row.conflicts.join(' ‖ '), catalog_record: row.target, sku_before: row.skuOld, sku_proposed: row.skuProposed, sku_after: row.skuNew, eur_before: row.eurOld, eur_after: row.eurNew,
    match_type: row.matchType, match_score: row.matchScore?.toString() ?? '', match_reasons: row.matchReasons, sku_apply: row.canApplySku ? 'Evet' : 'Hayır', price_apply: row.canApplyPrice ? 'Evet' : 'Hayır',
  }));
}
