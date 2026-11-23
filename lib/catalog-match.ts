import { ISSUE, namesCompatible, normalizeName, normalizeSku, type WorkbookRow } from './catalog-workbook';

type CatalogProduct = {
  id: string;
  name: string;
  sku: string;
  regularPrice: number;
  salePrice: number | null;
  currencyCode: string;
  eurSalePrice?: { toNumber(): number } | null;
  category: { name: string; parent: { name: string } | null } | null;
  variants: Array<{ id: string; name: string; sku: string | null; price: number | null; salePrice: number | null; eurSalePrice?: { toNumber(): number } | null }>;
};

type SkuMatch = { productId: string; variantId: string | null; productName: string; variantName: string | null; currentPrice: number | null; currency: string };
type NameCandidate = { productId: string; productName: string; category: string | null; categoryMatches: boolean };

export function matchCatalogRows(rows: WorkbookRow[], products: CatalogProduct[]) {
  const skuIndex = new Map<string, SkuMatch[]>();
  const nameIndex = new Map<string, CatalogProduct[]>();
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
    const name = normalizeName(product.name);
    nameIndex.set(name, [...(nameIndex.get(name) ?? []), product]);
  }
  return rows.map((row) => {
    const candidates = skuIndex.get(normalizeSku(row.sku)) ?? [];
    const issues = [...row.issues];
    if (candidates.length > 1) issues.push('SKU katalogda birden fazla kayıtta kullanılıyor');
    let match = candidates.length === 1 ? candidates[0] : null;
    // A SKU that exists in the catalog but belongs to a differently named item is a coincidence, not a match.
    let skuConflict: { productName: string; variantName: string | null } | null = null;
    if (match && row.name && !namesCompatible(row.name, match.productName, match.variantName)) {
      skuConflict = { productName: match.productName, variantName: match.variantName };
      issues.push(`${ISSUE.skuUsedByOther}: ${match.productName}${match.variantName ? ` · ${match.variantName}` : ''}`);
      match = null;
    }
    if (match && row.price && match.currency !== 'EUR') issues.push('Mevcut fiyat EUR değil; para birimi dönüşümü manuel doğrulanmalı');
    const nameCandidates: NameCandidate[] = !match && candidates.length < 2 && row.name
      ? (nameIndex.get(normalizeName(row.name)) ?? []).map((product) => {
        const categories = [product.category?.name, product.category?.parent?.name].filter((value): value is string => Boolean(value));
        const sourceCategories = [row.category, row.generalName].filter(Boolean).map(normalizeName);
        return { productId: product.id, productName: product.name, category: product.category?.name ?? null, categoryMatches: categories.some((category) => sourceCategories.includes(normalizeName(category))) };
      }).sort((a, b) => Number(b.categoryMatches) - Number(a.categoryMatches))
      : [];
    if (nameCandidates.length) issues.push('Ürün adına göre olası eşleşme var; manuel kontrol gerekli');
    return { ...row, issues, match, skuConflict, nameCandidateCount: nameCandidates.length, nameCandidates: nameCandidates.slice(0, 5) };
  });
}
