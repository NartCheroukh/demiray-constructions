import { slugify } from './utils';

const electricToolBrands = ['Catpower', 'Bosch', 'Osaka'] as const;
const excludedElectricToolSkus = new Set(['ELAL-010', 'ELAL-020', 'ELAL-030']);
const ceramicBrands = ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik'] as const;
const hiddenBrandSkus = new Set(['ZK-020', 'ZK-030', 'ZK-040', 'ZK-100', 'ZK-110', 'ZK-120']);

export function shouldHideProductBrand(product: { name: string; sku: string }): boolean {
  if (product.sku.startsWith('DEV-') || hiddenBrandSkus.has(product.sku)) return true;
  const name = slugify(product.name);
  return (name.includes('seramik') && ['yapistir', 'tarak', 'tarag', 'tokmak'].some((term) => name.includes(term))) ||
    (name.includes('parke') && ['lamine', 'silte', 'kesim-hizar'].some((term) => name.includes(term)));
}

export function getProductDisplayBrand<T extends { name: string; isActive: boolean }>(
  product: { name: string; sku: string; brand?: T | null },
): T | null {
  return !shouldHideProductBrand(product) && product.brand?.isActive ? product.brand : null;
}

export function getElectricToolCardBrands(
  product: { categoryId: string | null; sku: string },
  electricToolCategoryIds: ReadonlySet<string>,
): readonly string[] {
  if (!product.categoryId || !electricToolCategoryIds.has(product.categoryId) ||
      product.sku.startsWith('DEV-') || excludedElectricToolSkus.has(product.sku)) {
    return [];
  }
  return electricToolBrands;
}

export function getFlooringCardBrands(product: { name: string; sku: string }): readonly string[] {
  if (shouldHideProductBrand(product)) return [];

  const name = product.name.toLocaleLowerCase('tr-TR');
  if (name.includes('seramik')) return ceramicBrands;
  return [];
}
