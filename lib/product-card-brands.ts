const electricToolBrands = ['Catpower', 'Bosch', 'Osaka'] as const;
const excludedElectricToolSkus = new Set(['ELAL-010', 'ELAL-020', 'ELAL-030']);
const ceramicBrands = ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik'] as const;
const laminateFlooringBrands = ['Çamsan Parke', 'Peli Parke'] as const;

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
  if (product.sku.startsWith('DEV-')) return [];

  const name = product.name.toLocaleLowerCase('tr-TR');
  if (name.includes('seramik')) return ceramicBrands;
  if (name.includes('parke') || name.includes('laminant')) return laminateFlooringBrands;
  return [];
}
