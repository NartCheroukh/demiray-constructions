import type { Prisma, PrismaClient } from '@prisma/client';
import { importSku, normalizeSku } from './catalog-workbook';

type Category = { name: string; parent: { name: string } | null } | null;

export type IdentityProduct = {
  id: string;
  name: string;
  sku: string;
  category: Category;
  brand?: { name: string } | null;
  variants: Array<{ id: string; name: string; sku: string | null }>;
};

export type IdentityCandidate = {
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  category: string | null;
  categoryMatches: boolean;
  score: number;
  reason: string;
};

type IdentityTarget = {
  product: IdentityProduct;
  variant: { id: string | null; name: string | null; sku: string | null };
  words: string[];
  brand: string;
};

export type IdentityIndex = {
  productsById: Map<string, IdentityProduct>;
  normalizedSkuOwners: Map<string, Array<{ product: IdentityProduct; variant: IdentityProduct['variants'][number] | null }>>;
  skuCounts: Map<string, number>;
  targets: Map<string, IdentityTarget[]>;
};

const signature = (words: string[]) => JSON.stringify([words.length, words.filter((word) => /\d/.test(word)).sort()]);

export function createIdentityIndex(products: IdentityProduct[]): IdentityIndex {
  const index: IdentityIndex = { productsById: new Map(), normalizedSkuOwners: new Map(), skuCounts: new Map(), targets: new Map() };
  for (const product of products) {
    index.productsById.set(product.id, product);
    const brand = identityWords(product.brand?.name ?? '').join(' ');
    const variants = [{ id: null, name: null, sku: product.sku }, ...product.variants];
    for (const variant of variants) {
      if (variant.sku) {
        const key = variant.sku.toLocaleUpperCase('tr-TR');
        index.skuCounts.set(key, (index.skuCounts.get(key) ?? 0) + 1);
        const normalized = normalizeSku(variant.sku);
        const owners = index.normalizedSkuOwners.get(normalized) ?? [];
        owners.push({ product, variant: variant.id === null ? null : variant });
        index.normalizedSkuOwners.set(normalized, owners);
      }
      const words = identityWords(variant.name ? `${product.name} ${variant.name}` : product.name).filter((word) => word !== 'VE');
      const key = signature(words);
      const targets = index.targets.get(key) ?? [];
      targets.push({ product, variant, words, brand });
      index.targets.set(key, targets);
    }
  }
  return index;
}

const identityIndex = (products: IdentityProduct[] | IdentityIndex) => Array.isArray(products) ? createIdentityIndex(products) : products;

export type IdentitySource = {
  source: unknown;
  issues: unknown;
  columns?: { sku?: number; name?: number };
};

type MatchRow = IdentitySource & {
  id: string;
  sku: string;
  name: string;
  categoryId: string | null;
  eurPrice: { toString(): string } | null;
  status: string;
  matchProductId: string | null;
  matchVariantId: string | null;
};

export type DraftAudit = { entityId: string | null; metadata: string | null };

export async function loadMatchApprovals(db: PrismaClient | Prisma.TransactionClient, rowIds: string[]) {
  if (!rowIds.length) return new Map<string, DraftAudit>();
  const logs = await db.auditLog.findMany({
    where: { entity: 'CatalogImportRow', entityId: { in: rowIds }, action: 'catalog_import_draft_updated' },
    select: { entityId: true, metadata: true }, orderBy: { createdAt: 'desc' },
  });
  const latest = new Map<string, DraftAudit>();
  for (const log of logs) if (log.entityId && !latest.has(log.entityId)) latest.set(log.entityId, log);
  return latest;
}

function approvedDraft(row: MatchRow, audit: DraftAudit | undefined) {
  if (!audit?.metadata || audit.entityId !== row.id) return null;
  const data: unknown = JSON.parse(audit.metadata);
  if (!data || typeof data !== 'object' || !('after' in data) || !data.after || typeof data.after !== 'object') return null;
  const after = data.after;
  if (!('productId' in after) || !('variantId' in after) || !('sku' in after) || !('name' in after) ||
    !('price' in after) || !('categoryId' in after) || !('status' in after) ||
    after.productId !== row.matchProductId || after.variantId !== row.matchVariantId ||
    after.sku !== row.sku || after.name !== row.name || after.price !== (row.eurPrice?.toString() ?? null) ||
    after.categoryId !== row.categoryId || after.status !== row.status || !row.matchProductId) return null;
  return data;
}

export function hasApprovedManualPrice(row: MatchRow, audit: DraftAudit | undefined) {
  const approval = approvedDraft(row, audit);
  return Boolean(row.status === 'PENDING' && row.eurPrice && approval &&
    'manualPriceApproved' in approval && approval.manualPriceApproved === true);
}

export function resolveApprovedIdentity(row: MatchRow, products: IdentityProduct[] | IdentityIndex, audit: DraftAudit | undefined) {
  const automatic = resolveWorkbookIdentity(row, products);
  if (automatic && automatic.productId === row.matchProductId && automatic.variantId === row.matchVariantId) {
    return { productId: automatic.productId, variantId: automatic.variantId, matchType: automatic.matchType, score: automatic.score, reason: automatic.reason };
  }
  const data = approvedDraft(row, audit);
  if (!data || !('manualMatchApproved' in data) || data.manualMatchApproved !== true) return null;
  const product = identityIndex(products).productsById.get(row.matchProductId!);
  if (!product || (row.matchVariantId && !product.variants.some((variant) => variant.id === row.matchVariantId))) return null;
  return { productId: row.matchProductId, variantId: row.matchVariantId, matchType: 'manual' as const, score: null, reason: 'Yönetici tarafından açıkça onaylandı' };
}

function sourceValue(source: unknown[], index: number) {
  const cell = source[index];
  if (!cell || typeof cell !== 'object' || Array.isArray(cell) || !('value' in cell)) return '';
  return typeof cell.value === 'string' ? cell.value.trim() : '';
}

export function resolveWorkbookIdentity(row: IdentitySource, products: IdentityProduct[] | IdentityIndex) {
  if (!Array.isArray(row.source) || row.source.length < 14 || row.source.length > 18) return null;
  const source = row.source;
  const marker = source[source.length - 1];
  const hasMarker = Boolean(marker && typeof marker === 'object' && !Array.isArray(marker) &&
    'value' in marker && typeof marker.value === 'string' && marker.value.startsWith('catalog-eur-validation-'));
  const cellCount = source.length - Number(hasMarker);
  if (cellCount !== 14 && cellCount !== 15 && cellCount !== 16 && cellCount !== 17) return null;
  const issues = Array.isArray(row.issues) ? row.issues : [];
  const unreliableSku = issues.includes('SKU geçersiz') || issues.includes('Dosyada yinelenen SKU');
  const sku = unreliableSku ? '' : sourceValue(source, 2);
  const markerColumns = hasMarker && marker && typeof marker === 'object' && !Array.isArray(marker) && 'columns' in marker &&
    marker.columns && typeof marker.columns === 'object' && !Array.isArray(marker.columns) ? marker.columns : null;
  const columns = row.columns ?? markerColumns;
  if (!sourceValue(source, 3) && sku && columns && 'sku' in columns && !('name' in columns)) {
    const key = normalizeSku(importSku(sku));
    const owners = identityIndex(products).normalizedSkuOwners.get(key) ?? [];
    if (owners.length !== 1) return null;
    const { product, variant } = owners[0];
    return { productId: product.id, variantId: variant?.id ?? null, productName: product.name, variantName: variant?.name ?? null,
      category: product.category?.name ?? null, categoryMatches: false, score: 100, reason: 'Tekil SKU eşleşmesi', matchType: 'exact' as const, margin: null };
  }
  const variantName = cellCount === 17 ? sourceValue(source, 16) : '';
  const result = findIdentityCandidates(
    [sourceValue(source, 3), variantName].filter(Boolean).join(' '), sku, [sourceValue(source, 0), sourceValue(source, 1)],
    cellCount >= 15 ? sourceValue(source, 4) : '', products,
  );
  const candidate = result.safe ? result.candidates[0] : null;
  return candidate ? { ...candidate, matchType: candidate.score === 100 ? 'exact' as const : 'fuzzy' as const, margin: result.margin } : null;
}

export function identityWords(value: string) {
  return value.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/ı/g, 'I')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/(^|[^\p{L}\p{N}])(\d+(?:[.,]\d+)?)(KG|MM|CM|GR|M|G|W)(?=$|[^\p{L}\p{N}])/gu, '$1$2 $3')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
}

export function damerauLevenshtein(a: string, b: string) {
  const rows = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) rows[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

// Require every word to be accounted for. Numeric and model tokens must be exact.
function wordDistance(source: string[], target: string[], allowThreeEdits = false): number | null {
  if (!source.length || source.length !== target.length || source.length > 30) return null;
  const sourceLengths = source.map((word) => word.length).sort((a, b) => a - b);
  const targetLengths = target.map((word) => word.length).sort((a, b) => a - b);
  if (sourceLengths.reduce((sum, length, index) => sum + Math.abs(length - targetLengths[index]), 0) > (allowThreeEdits ? 3 : 2)) return null;
  const pairs: Array<{ left: number; right: number; distance: number }> = [];
  for (let left = 0; left < source.length; left += 1) {
    for (let right = 0; right < target.length; right += 1) {
      const a = source[left];
      const b = target[right];
      if (a === b) pairs.push({ left, right, distance: 0 });
      else if (!/\d/.test(a + b) && Math.min(a.length, b.length) >= 5 && Math.max(a.length, b.length) <= 128 && Math.abs(a.length - b.length) <= 2) {
        const distance = damerauLevenshtein(a, b);
        const limit = allowThreeEdits && Math.max(a.length, b.length) >= 6 ? 2 : Math.min(2, Math.floor(Math.max(a.length, b.length) / 4));
        if (distance <= limit) pairs.push({ left, right, distance });
      }
    }
  }
  pairs.sort((a, b) => a.distance - b.distance);
  const leftUsed = new Set<number>();
  const rightUsed = new Set<number>();
  let distance = 0;
  let exact = 0;
  let exactLong = 0;
  let exceedsOriginalLimit = false;
  for (const pair of pairs) {
    if (leftUsed.has(pair.left) || rightUsed.has(pair.right)) continue;
    leftUsed.add(pair.left);
    rightUsed.add(pair.right);
    distance += pair.distance;
    if (pair.distance === 0) {
      exact += 1;
      if (source[pair.left].length >= 5) exactLong += 1;
    }
    if (pair.distance > Math.min(2, Math.floor(Math.max(source[pair.left].length, target[pair.right].length) / 4))) exceedsOriginalLimit = true;
  }
  if (leftUsed.size !== source.length) return null;
  if (distance <= 2 && !exceedsOriginalLimit) return distance;
  return allowThreeEdits && distance === 3 && source.length >= 4 && exact >= 2 && exactLong >= 1 ? distance : null;
}

function categorySimilarity(labels: string[], category: Category) {
  const catalog = [category?.name, category?.parent?.name].filter((value): value is string => Boolean(value));
  return labels.some((label) => catalog.some((name) => wordDistance(identityWords(label), identityWords(name)) !== null));
}

export function findIdentityCandidates(
  name: string,
  sku: string,
  categories: string[],
  brand: string,
  products: IdentityProduct[] | IdentityIndex,
) {
  const index = identityIndex(products);
  const source = identityWords(name).filter((word) => word !== 'VE');
  const sourceBrand = identityWords(brand).join(' ');
  const skuKey = sku.toLocaleUpperCase('tr-TR');
  const skuOwners = index.skuCounts.get(skuKey) ?? 0;
  const candidates: Array<IdentityCandidate & { rank: number; brandVerified: boolean }> = [];
  for (const { product, variant, words: target, brand: productBrand } of index.targets.get(signature(source)) ?? []) {
    if (sourceBrand && productBrand && sourceBrand !== productBrand) continue;
      const distance = wordDistance(source, target, true);
      if (distance === null) continue;
      const categoryMatches = categorySimilarity(categories.filter(Boolean), product.category);
      const score = Math.max(0, 100 - distance * 2);
      const skuMatches = Boolean(skuOwners === 1 && variant.sku && skuKey === variant.sku.toLocaleUpperCase('tr-TR'));
      const brandVerified = !sourceBrand || sourceBrand === productBrand;
      const identityVerified = brandVerified || (!productBrand && skuMatches);
      const reason = [
        distance ? `${distance} harf farkı; tüm kelimeler eşleşiyor` : 'Ürün adı eşleşiyor',
        categoryMatches ? 'kategori benzer' : 'kategori doğrulanmadı',
        skuMatches ? 'SKU eşleşiyor' : '',
        brandVerified ? '' : 'marka doğrulanmadı',
      ].filter(Boolean).join(' · ');
      candidates.push({
        productId: product.id, variantId: variant.id, productName: product.name,
        variantName: variant.name, category: product.category?.name ?? null, categoryMatches,
        score, reason, rank: score + (categoryMatches ? 6 : 0) + (skuMatches ? 5 : 0), brandVerified: identityVerified,
      });
  }
  candidates.sort((a, b) => b.rank - a.rank || a.productId.localeCompare(b.productId) || (a.variantId ?? '').localeCompare(b.variantId ?? ''));
  const first = candidates[0];
  const second = candidates[1];
  return {
    candidates: candidates.map((candidate): IdentityCandidate => ({
      productId: candidate.productId, variantId: candidate.variantId, productName: candidate.productName,
      variantName: candidate.variantName, category: candidate.category, categoryMatches: candidate.categoryMatches,
      score: candidate.score, reason: candidate.reason,
    })),
    safe: Boolean(first && first.score >= 94 && first.brandVerified && (!second || first.rank - second.rank >= (first.score === 94 ? 8 : 5))),
    margin: first && second ? first.rank - second.rank : null,
  };
}
