const electricToolBrands = ['Catpower', 'Bosch', 'Osaka'] as const;
const excludedElectricToolSkus = new Set(['ELAL-010', 'ELAL-020', 'ELAL-030']);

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
