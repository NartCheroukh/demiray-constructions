import { createIdentityIndex, findIdentityCandidates, resolveWorkbookIdentity } from './catalog-identity';
import { importSku, ISSUE, namesCompatible, normalizeSku, type WorkbookRow } from './catalog-workbook';

type CatalogProduct = {
  id: string;
  name: string;
  sku: string;
  regularPrice: number;
  salePrice: number | null;
  currencyCode: string;
  eurSalePrice?: { toNumber(): number } | null;
  category: { name: string; parent: { name: string } | null } | null;
  brand?: { name: string } | null;
  variants: Array<{ id: string; name: string; sku: string | null; price: number | null; salePrice: number | null; eurSalePrice?: { toNumber(): number } | null }>;
};

type SkuMatch = { productId: string; variantId: string | null; productName: string; variantName: string | null; currentPrice: number | null; currency: string };
export function matchCatalogRows(rows: WorkbookRow[], products: CatalogProduct[]) {
  const identities = createIdentityIndex(products);
  const productById = new Map(products.map((product) => [product.id, product]));
  const skuIndex = new Map<string, SkuMatch[]>();
  for (const product of products) {
    const add = (sku: string, match: SkuMatch) => {
      const key = normalizeSku(sku);
      skuIndex.set(key, [...(skuIndex.get(key) ?? []), match]);
    };
    const currentPrice = product.eurSalePrice?.toNumber() ?? product.salePrice ?? product.regularPrice;
    add(product.sku, { productId: product.id, variantId: null, productName: product.name, variantName: null, currentPrice, currency: product.eurSalePrice ? 'EUR' : product.currencyCode });
    for (const variant of product.variants) {
      if (variant.sku) add(variant.sku, { productId: product.id, variantId: variant.id, productName: product.name, variantName: variant.name, currentPrice: variant.eurSalePrice?.toNumber() ?? variant.salePrice ?? variant.price, currency: variant.eurSalePrice ? 'EUR' : product.currencyCode });
    }
  }
  return rows.map((row) => {
    const candidates = skuIndex.get(normalizeSku(importSku(row.sku))) ?? [];
    const issues = [...row.issues];
    if (row.sku && importSku(row.sku) !== row.sku.trim()) issues.push(`SKU biçimi normalize edildi: ${importSku(row.sku)}`);
    if (candidates.length > 1) {
      issues.push('SKU katalogda birden fazla kayıtta kullanılıyor');
      if (row.source.length >= 16) issues.push(ISSUE.manualConflict);
    }
    let match = candidates.length === 1 ? candidates[0] : null;
    // A SKU that exists in the catalog but belongs to a differently named item is a coincidence, not a match.
    let skuConflict: { productName: string; variantName: string | null } | null = null;
    const sourceVariant = row.source[16]?.value;
    const matchName = typeof sourceVariant === 'string' && sourceVariant.trim() ? `${row.name} ${sourceVariant}` : row.name;
    if (match && row.name && !namesCompatible(matchName, match.productName, match.variantName)) {
      skuConflict = { productName: match.productName, variantName: match.variantName };
      issues.push(`${ISSUE.skuUsedByOther}: ${match.productName}${match.variantName ? ` · ${match.variantName}` : ''}`);
      if (row.source.length >= 16) issues.push(ISSUE.manualConflict);
      match = null;
    }
    const identity = resolveWorkbookIdentity(row, identities);
    if (identity) {
      const product = productById.get(identity.productId);
      const variant = identity.variantId ? product?.variants.find((item) => item.id === identity.variantId) : null;
      if (product && (!identity.variantId || variant)) {
        if (skuConflict && candidates[0]?.productId === identity.productId && candidates[0]?.variantId === identity.variantId) {
          const warning = issues.findIndex((issue) => issue.startsWith(ISSUE.skuUsedByOther));
          if (warning >= 0) issues.splice(warning, 1);
          const manualConflict = issues.indexOf(ISSUE.manualConflict);
          if (manualConflict >= 0 && !row.issues.includes(ISSUE.manualConflict)) issues.splice(manualConflict, 1);
          skuConflict = null;
        }
        match = {
          productId: product.id, variantId: variant?.id ?? null, productName: product.name, variantName: variant?.name ?? null,
          currentPrice: variant ? variant.eurSalePrice?.toNumber() ?? variant.salePrice ?? variant.price : product.eurSalePrice?.toNumber() ?? product.salePrice ?? product.regularPrice,
          currency: (variant ? variant.eurSalePrice : product.eurSalePrice) ? 'EUR' : product.currencyCode,
        };
      }
    }
    if (match && row.price && match.currency !== 'EUR') issues.push('Mevcut fiyat EUR değil; para birimi dönüşümü manuel doğrulanmalı');
    const sourceBrand = row.source.length >= 15 && typeof row.source[4].value === 'string' ? row.source[4].value : '';
    const nameCandidates = !match && row.name
      ? findIdentityCandidates(row.name, row.sku, [row.category, row.generalName], sourceBrand, identities).candidates
      : [];
    if (nameCandidates.length) issues.push('Ürün adına göre olası eşleşme var; manuel kontrol gerekli');
    return { ...row, normalizedSku: importSku(row.sku), issues, match, skuConflict, identity, nameCandidateCount: nameCandidates.length, nameCandidates: nameCandidates.slice(0, 5) };
  });
}
