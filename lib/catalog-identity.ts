import type { Prisma, PrismaClient } from '@prisma/client';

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

export type IdentitySource = {
  source: unknown;
  issues: unknown;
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

type DraftAudit = { entityId: string | null; metadata: string | null };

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

export function resolveApprovedIdentity(row: MatchRow, products: IdentityProduct[], audit: DraftAudit | undefined) {
  const automatic = resolveWorkbookIdentity(row, products);
  if (automatic && automatic.productId === row.matchProductId && automatic.variantId === row.matchVariantId) {
    return { productId: automatic.productId, variantId: automatic.variantId, matchType: automatic.matchType, score: automatic.score, reason: automatic.reason };
  }
  if (!audit?.metadata) return null;
  const data: unknown = JSON.parse(audit.metadata);
  if (!data || typeof data !== 'object' || !('manualMatchApproved' in data) || data.manualMatchApproved !== true ||
    !('after' in data) || !data.after || typeof data.after !== 'object') return null;
  const after = data.after;
  if (!('productId' in after) || !('variantId' in after) || !('sku' in after) || !('name' in after) ||
    !('price' in after) || !('categoryId' in after) || !('status' in after) ||
    after.productId !== row.matchProductId || after.variantId !== row.matchVariantId ||
    after.sku !== row.sku || after.name !== row.name || after.price !== (row.eurPrice?.toString() ?? null) ||
    after.categoryId !== row.categoryId || after.status !== row.status || !row.matchProductId) return null;
  const product = products.find((item) => item.id === row.matchProductId);
  if (!product || (row.matchVariantId && !product.variants.some((variant) => variant.id === row.matchVariantId))) return null;
  return { productId: row.matchProductId, variantId: row.matchVariantId, matchType: 'manual' as const, score: null, reason: 'Yönetici tarafından açıkça onaylandı' };
}

function sourceValue(source: unknown[], index: number) {
  const cell = source[index];
  if (!cell || typeof cell !== 'object' || Array.isArray(cell) || !('value' in cell)) return '';
  return typeof cell.value === 'string' ? cell.value.trim() : '';
}

export function resolveWorkbookIdentity(row: IdentitySource, products: IdentityProduct[]) {
  if (!Array.isArray(row.source) || row.source.length < 14 || row.source.length > 16) return null;
  const source = row.source;
  const marker = source[source.length - 1];
  const hasMarker = Boolean(marker && typeof marker === 'object' && !Array.isArray(marker) &&
    'value' in marker && typeof marker.value === 'string' && marker.value.startsWith('catalog-eur-validation-'));
  const cellCount = source.length - Number(hasMarker);
  if (cellCount !== 14 && cellCount !== 15) return null;
  const issues = Array.isArray(row.issues) ? row.issues : [];
  const unreliableSku = issues.includes('SKU geçersiz') || issues.includes('Dosyada yinelenen SKU');
  const sku = unreliableSku ? '' : sourceValue(source, 2);
  const result = findIdentityCandidates(
    sourceValue(source, 3), sku, [sourceValue(source, 0), sourceValue(source, 1)],
    cellCount === 15 ? sourceValue(source, 4) : '', products,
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
  products: IdentityProduct[],
) {
  const source = identityWords(name).filter((word) => word !== 'VE');
  const sourceBrand = identityWords(brand).join(' ');
  const skuKey = sku.toLocaleUpperCase('tr-TR');
  const skuOwners = skuKey ? products.reduce((count, product) => count + Number(product.sku.toLocaleUpperCase('tr-TR') === skuKey) +
    product.variants.filter((variant) => variant.sku?.toLocaleUpperCase('tr-TR') === skuKey).length, 0) : 0;
  const candidates: Array<IdentityCandidate & { rank: number; brandVerified: boolean }> = [];
  for (const product of products) {
    const productBrand = identityWords(product.brand?.name ?? '').join(' ');
    if (sourceBrand && productBrand && sourceBrand !== productBrand) continue;
    const variants = [{ id: null, name: null, sku: product.sku }, ...product.variants];
    for (const variant of variants) {
      const target = identityWords(variant.name ? `${product.name} ${variant.name}` : product.name).filter((word) => word !== 'VE');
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
