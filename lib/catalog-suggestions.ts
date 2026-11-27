import { categoriesCompatible, importSku, ISSUE, normalizeName, normalizeSku } from './catalog-workbook';

export type SuggestionRow = {
  id: string;
  importId: string;
  sku: string;
  normalizedSku: string;
  name: string;
  categoryLabel: string;
  generalName: string;
  status: string;
  matchProductId: string | null;
  matchVariantId: string | null;
  issues: unknown;
};

export type SuggestionProduct = {
  id: string;
  name: string;
  sku: string;
  category: { name: string; parent: { name: string } | null } | null;
  variants: Array<{ id: string; sku: string | null }>;
};

export type SkuSuggestion = { rowId: string; productId: string; productName: string; oldSku: string; newSku: string };

export type HeldReason =
  | 'not_pending' | 'already_matched' | 'name_missing' | 'invalid_sku' | 'duplicate_in_file' | 'no_name_match'
  | 'ambiguous_name' | 'category_mismatch' | 'shared_target' | 'sku_in_use';

export const HELD_REASON_LABELS: Record<HeldReason, string> = {
  not_pending: 'Bekleyen değil',
  already_matched: 'Zaten eşleştirilmiş',
  name_missing: 'Excel ürün adı eksik',
  invalid_sku: 'SKU geçersiz',
  duplicate_in_file: 'Dosyada yinelenen SKU',
  no_name_match: 'Katalogda aynı adlı ürün yok',
  ambiguous_name: 'Aynı adlı birden fazla ürün var',
  category_mismatch: 'Kategori uyuşmuyor',
  shared_target: 'Aynı ürünü birden fazla satır hedefliyor',
  sku_in_use: 'SKU başka bir kayıtta kullanılıyor',
};

function categoryCompatible(row: SuggestionRow, product: SuggestionProduct) {
  return Boolean(row.categoryLabel || row.generalName) && categoriesCompatible([row.categoryLabel, row.generalName], product.category);
}

/**
 * Suggests Excel SKU assignments for unmatched rows using exact product names. A suggestion is "safe" only when
 * the name is unique in the catalog, the category agrees, and nothing else competes for the product or the SKU.
 * Replacing any existing SKU requires separate approval in the import wizard.
 */
export function suggestSkuAssignments(rows: SuggestionRow[], products: SuggestionProduct[]) {
  const byName = new Map<string, SuggestionProduct[]>();
  const skuUse = new Map<string, Set<string>>();
  const addSkuUse = (sku: string | null, target: string) => {
    if (!sku) return;
    const key = normalizeSku(sku);
    skuUse.set(key, (skuUse.get(key) ?? new Set()).add(target));
  };
  for (const product of products) {
    const key = normalizeName(product.name);
    byName.set(key, [...(byName.get(key) ?? []), product]);
    addSkuUse(product.sku, `p:${product.id}`);
    for (const variant of product.variants) addSkuUse(variant.sku, `v:${variant.id}`);
  }
  const fileCounts = new Map<string, number>();
  for (const row of rows) fileCounts.set(`${row.importId}|${row.normalizedSku}`, (fileCounts.get(`${row.importId}|${row.normalizedSku}`) ?? 0) + 1);

  const held: Array<{ rowId: string; reason: HeldReason }> = [];
  const candidates: Array<{ row: SuggestionRow; product: SuggestionProduct }> = [];
  for (const row of rows) {
    const hold = (reason: HeldReason) => held.push({ rowId: row.id, reason });
    if (row.status !== 'PENDING') { hold('not_pending'); continue; }
    if (row.matchProductId || row.matchVariantId) { hold('already_matched'); continue; }
    if (!row.name.trim()) { hold('name_missing'); continue; }
    const key = normalizeSku(importSku(row.sku));
    if (!key || key.length > 80 || row.normalizedSku !== key || (Array.isArray(row.issues) && row.issues.includes(ISSUE.invalidSku))) { hold('invalid_sku'); continue; }
    if ((fileCounts.get(`${row.importId}|${row.normalizedSku}`) ?? 0) > 1 ||
      (Array.isArray(row.issues) && row.issues.includes(ISSUE.duplicateInFile))) { hold('duplicate_in_file'); continue; }
    const named = byName.get(normalizeName(row.name)) ?? [];
    if (!named.length) { hold('no_name_match'); continue; }
    if (named.length > 1) { hold('ambiguous_name'); continue; }
    const product = named[0];
    if (!categoryCompatible(row, product)) { hold('category_mismatch'); continue; }
    if ([...(skuUse.get(key) ?? [])].some((target) => target !== `p:${product.id}`)) { hold('sku_in_use'); continue; }
    candidates.push({ row, product });
  }
  const perProduct = new Map<string, number>();
  for (const { product } of candidates) perProduct.set(product.id, (perProduct.get(product.id) ?? 0) + 1);
  const safe: SkuSuggestion[] = [];
  for (const { row, product } of candidates) {
    if ((perProduct.get(product.id) ?? 0) > 1) { held.push({ rowId: row.id, reason: 'shared_target' }); continue; }
    if (normalizeSku(product.sku) === normalizeSku(importSku(row.sku))) { held.push({ rowId: row.id, reason: 'already_matched' }); continue; }
    safe.push({ rowId: row.id, productId: product.id, productName: product.name, oldSku: product.sku, newSku: importSku(row.sku) });
  }
  return { safe, held };
}

export function countHeldReasons(held: Array<{ reason: HeldReason }>) {
  const counts: Partial<Record<HeldReason, number>> = {};
  for (const { reason } of held) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}
