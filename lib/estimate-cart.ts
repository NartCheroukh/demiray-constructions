import type { Prisma } from '@prisma/client';
import { getEstimateDisplayUnit } from './sale-currency';
import { isCableQuoteOnly } from './cable-options';

export type EstimateFields = {
  eurPriceEstimate?: Prisma.Decimal | null;
  eurPriceEstimateMetadata?: Prisma.JsonValue | null;
};

type Item = {
  product: EstimateFields & { id: string; sku: string; unit: string; isActive: boolean; _count?: { variants: number } };
  variant: (EstimateFields & { id?: string; isActive: boolean; productId: string }) | null;
  variantId: string | null;
  unitSnapshot: string | null;
};

// A quote request carries a quantity and a unit only. Never snapshot an estimated
// amount as an order price. The tag also prevents reinterpreting the line as a
// purchase after a catalog edit or a deleted variant.
export function isEstimateLine(snapshot: string | null) {
  return snapshot?.startsWith('quote-v1:') === true;
}

export function estimateSnapshot(unit: string, displayUnit: string | null, variantId: string | null) {
  return 'quote-v1:' + JSON.stringify([unit, displayUnit || unit, variantId]);
}

export function estimateLineUnit({product,variant,variantId,unitSnapshot}: Item) {
  if (!isEstimateLine(unitSnapshot) || !product.isActive || product.sku.startsWith('DEV-') ||
      isCableQuoteOnly(product.sku) || (variant?.id ?? null) !== variantId ||
      (variant && (!variant.isActive || variant.productId !== product.id)) ||
      (!variant && product._count?.variants)) return null;
  const source = variant ?? product;
  if (!source.eurPriceEstimate?.gt(0)) return null;
  const displayUnit = getEstimateDisplayUnit(source.eurPriceEstimateMetadata);
  if (estimateSnapshot(product.unit,displayUnit,variantId) !== unitSnapshot) return null;
  return displayUnit || product.unit;
}
