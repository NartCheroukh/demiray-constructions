import type { Prisma, PrismaClient } from '@prisma/client';
import { catalogVersions, EUR_SKIP_LABELS, selectReadyEurRows } from './catalog-bulk';
import { HELD_REASON_LABELS, suggestSkuAssignments } from './catalog-suggestions';
import { PRICE_BLOCKING_ISSUES, ISSUE, normalizeName, normalizeSku } from './catalog-workbook';
import { excelSourceMatchesPrice, hasVerifiedWorkbookSource } from './eur-pricing';

type Db = PrismaClient | Prisma.TransactionClient;

export type PlanAction = 'sku_and_price' | 'sku' | 'price' | 'unchanged' | 'review' | 'new';

export type PlanRow = {
  rowId: string;
  rowNumber: number;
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
  eurOld: string;
  eurNew: string;
  productVersion: string;
  variantVersion: string;
  rowVersion: string;
};

export const ACTION_LABELS: Record<PlanAction, string> = {
  sku_and_price: 'SKU ata + EUR fiyatı yaz',
  sku: 'SKU ata',
  price: 'EUR fiyatı yaz',
  unchanged: 'Değişmeyecek',
  review: 'İnceleme gerekli (değişmeyecek)',
  new: 'Katalogda yok (eklenmeyecek)',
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
  const [rows, products, versions] = await Promise.all([
    db.catalogImportRow.findMany({ where: { importId }, orderBy: { rowNumber: 'asc' } }),
    db.product.findMany({ select: { id: true, name: true, sku: true, eurSalePrice: true, category: { select: { name: true, parent: { select: { name: true } } } }, variants: { select: { id: true, name: true, sku: true, eurSalePrice: true } } } }),
    catalogVersions(db, importId),
  ]);
  const suggestions = suggestSkuAssignments(rows, products);
  const ready = await selectReadyEurRows(db, importId);
  const safeById = new Map(suggestions.safe.map((item) => [item.rowId, item]));
  const heldById = new Map(suggestions.held.map((item) => [item.rowId, item.reason]));
  const readyById = new Map(ready.ready.map((item) => [item.rowId, item]));
  const skippedById = new Map(ready.skipped.map((item) => [item.rowId, item.reason]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const byName = new Map<string, typeof products>();
  const owners = new Map<string, Array<{ label: string }>>();
  const own = (sku: string | null, label: string) => { if (sku) owners.set(normalizeSku(sku), [...(owners.get(normalizeSku(sku)) ?? []), { label }]); };
  for (const product of products) {
    byName.set(normalizeName(product.name), [...(byName.get(normalizeName(product.name)) ?? []), product]);
    own(product.sku, `Ürün: ${product.name} · SKU ${product.sku}`);
    for (const variant of product.variants) own(variant.sku, `Varyant: ${product.name} · ${variant.name} · SKU ${variant.sku}`);
  }
  const categoryName = (product: (typeof products)[number]) => [product.category?.parent?.name, product.category?.name].filter(Boolean).join(' / ') || 'Kategorisiz';
  const describe = (product: (typeof products)[number]) => `${product.name} · SKU ${product.sku} · ${categoryName(product)}`;
  const categoryDetail = (row: (typeof rows)[number], product: (typeof products)[number]) =>
    `Excel kategorisi: ${[row.categoryLabel, row.generalName].filter(Boolean).join(' / ') || 'belirtilmemiş'}; katalog kategorisi: ${categoryName(product)}.`;

  const plan: PlanRow[] = rows.map((row) => {
    const base: PlanRow = {
      rowId: row.id, rowNumber: row.rowNumber, sku: row.sku, name: row.name, category: [row.generalName, row.categoryLabel].filter(Boolean).join(' / '),
      action: 'unchanged', reasonCode: '', reason: '', detail: '', conflicts: [], target: '', productId: '', variantId: '', skuOld: '', skuNew: '', eurOld: '', eurNew: row.eurPrice?.toFixed(2) ?? '', productVersion: '', variantVersion: '', rowVersion: versions.rows.get(row.id) ?? '',
    };
    const result = (action: PlanAction, code = '', detail = '', extra: Partial<PlanRow> = {}): PlanRow => ({ ...base, ...extra, productVersion: versions.products.get(extra.productId ?? '') ?? '', variantVersion: versions.variants.get(extra.variantId ?? '') ?? '', action, reasonCode: code, reason: code ? (REVIEW_LABELS[code] ?? code) : '', detail });
    if (row.status !== 'PENDING') return result('unchanged', 'rejected');
    if (!row.name.trim()) return result('review', 'name_missing');
    if (!row.sku.trim()) return result('review', 'invalid_sku', 'Excel ürün kodu eksik.');
    if (!hasVerifiedWorkbookSource(row.source)) return result('review', 'source_mismatch', 'Bu eski taslak güncel doğrulamadan geçmedi; dosyayı yeniden yükleyin.');
    const sameSku = rows.filter((other) => other.id !== row.id && other.normalizedSku === row.normalizedSku).map((other) => other.rowNumber);
    if (sameSku.length) return result('review', 'duplicate_in_file', `Aynı SKU'lu Excel satırları: ${sameSku.join(', ')}`);

    const stored = row.matchProductId ? productById.get(row.matchProductId) : undefined;
    if (stored) {
      const variant = row.matchVariantId ? stored.variants.find((item) => item.id === row.matchVariantId) : null;
      const target = variant ? `Varyant: ${stored.name} · ${variant.name}` : `Ürün: ${stored.name}`;
      const currentSku = variant ? variant.sku : stored.sku;
      const eurOld = (variant ? variant.eurSalePrice : stored.eurSalePrice)?.toFixed(2) ?? '';
      const info = { target, productId: stored.id, variantId: variant?.id ?? '', skuOld: currentSku ?? '', skuNew: currentSku ?? '', eurOld };
      if (normalizeSku(currentSku ?? '') !== row.normalizedSku) {
        const others = owners.get(row.normalizedSku) ?? [];
        return others.length
          ? result('review', 'sku_conflict', `Mevcut kayıt: ${target} (SKU ${currentSku ?? '—'})`, { ...info, conflicts: others.map((item) => item.label) })
          : result('review', 'manual_match_pending', `Mevcut kayıt: ${target} (SKU ${currentSku ?? '—'}); Excel SKU'su ${row.sku}`, info);
      }
      if (hasHardPriceIssue(row.issues)) return result('review', 'price_issue', (row.issues as string[]).join(' | '), info);
      const next = readyById.get(row.id);
      if (next) return result('price', '', '', { ...info, eurNew: next.price });
      const skip = skippedById.get(row.id);
      if (skip === 'unchanged') return result('unchanged', 'unchanged', 'EUR fiyatı zaten Excel ile aynı.', info);
      if (skip === 'no_price') return result('unchanged', 'no_price', 'Excel’de fiyat yok; mevcut fiyat korunur.', info);
      if (skip === 'category_mismatch') return result('review', skip, categoryDetail(row, stored), info);
      return result('review', skip ?? 'no_match', `Mevcut kayıt: ${target}`, info);
    }

    const existing = owners.get(row.normalizedSku) ?? [];
    if (existing.length) {
      return result('review', existing.length > 1 ? 'sku_multi_owner' : 'sku_conflict', existing.length > 1 ? 'SKU birden fazla kayıtta kullanılıyor.' : 'Bu SKU zaten bir katalog kaydına ait ve ad uyuşmuyor.', { conflicts: existing.map((item) => item.label) });
    }
    const safe = safeById.get(row.id);
    if (safe) {
      const eurOld = productById.get(safe.productId)?.eurSalePrice?.toFixed(2) ?? '';
      const hardPriceIssue = hasHardPriceIssue(row.issues);
      const sourceMatches = excelSourceMatchesPrice(row);
      const withPrice = !hardPriceIssue && sourceMatches && row.eurPrice?.toFixed(2) !== eurOld && !(row.issues as unknown[] | null)?.includes(ISSUE.missingPrice);
      const priceIssues = hardPriceIssue ? (row.issues as string[]).join(' | ') : row.eurPrice && !sourceMatches ? EUR_SKIP_LABELS.source_mismatch : '';
      return result(withPrice ? 'sku_and_price' : 'sku', '', priceIssues, { target: `Ürün: ${safe.productName}`, productId: safe.productId, skuOld: safe.oldSku, skuNew: safe.newSku, eurOld, eurNew: withPrice ? row.eurPrice!.toFixed(2) : '' });
    }
    const held = heldById.get(row.id) ?? 'no_name_match';
    if (held === 'no_name_match') return result('new', 'no_name_match', 'Katalogda aynı adlı ürün yok; yeni ürün eklenmediği için işlem yapılmaz.');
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

export const PLAN_COLUMNS = ['excel_row', 'sku', 'name', 'category', 'action', 'reason', 'detail', 'conflicts', 'catalog_record', 'sku_before', 'sku_after', 'eur_before', 'eur_after'] as const;

export function planToCsvRows(plan: PlanRow[]) {
  return plan.map((row) => ({
    excel_row: String(row.rowNumber), sku: row.sku, name: row.name, category: row.category, action: ACTION_LABELS[row.action], reason: row.reason, detail: row.detail,
    conflicts: row.conflicts.join(' ‖ '), catalog_record: row.target, sku_before: row.skuOld, sku_after: row.skuNew, eur_before: row.eurOld, eur_after: row.eurNew,
  }));
}
