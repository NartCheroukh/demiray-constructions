import { sizeRule } from './workwear';
import { Prisma } from '@prisma/client';
import { isCableQuoteOnly } from './cable-options';

type PriceProduct = { id?: string; sku?: string; unit?: string; currencyCode: string; pricingMode: string; eurSalePrice?: Prisma.Decimal | null; regularPrice?: number; salePrice?: number | null };
type PriceVariant = { id?: string; eurSalePrice?: Prisma.Decimal | null; price?: number | null; salePrice?: number | null };
type PriceEstimateFields = { eurPriceEstimate?: Prisma.Decimal | null; eurPriceEstimateMetadata?: Prisma.JsonValue | null };

export type EurPriceEstimate = {
  amount: Prisma.Decimal;
  displayUnit: string | null;
};

// Only this product, variant, unit and price were explicitly confirmed together.
export const confirmedRebarPrice = {
  productId: 'cmuomjk3n000dorul71x2lbtz',
  variantId: 'cmuqxczut0002emsikfhu5gfq',
  unit: 'kg',
  eur: '1.53',
} as const;

function getConfiguredEurPrice(product: PriceProduct, variant?: PriceVariant | null): Prisma.Decimal | null {
  if (product.pricingMode !== 'FIXED') return null;
  const explicit = variant ? variant.eurSalePrice : product.eurSalePrice;
  if (explicit) return explicit.gt(0) ? explicit : null;
  if (product.currencyCode === 'EUR') {
    const legacy = variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice);
    if (legacy != null) return Number.isFinite(legacy) && legacy > 0 ? new Prisma.Decimal(legacy.toString()) : null;
  }
  if (variant && product.id === confirmedRebarPrice.productId && variant.id === confirmedRebarPrice.variantId &&
      product.unit === confirmedRebarPrice.unit && product.eurSalePrice?.equals(confirmedRebarPrice.eur)) {
    return product.eurSalePrice;
  }
  return null;
}

export function getEurBaseDisplayPrice(product: PriceProduct): Prisma.Decimal | null {
  return getConfiguredEurPrice(product);
}

export function getEurSalePrice(product: PriceProduct, variant?: PriceVariant | null): Prisma.Decimal | null {
  if (product.sku && isCableQuoteOnly(product.sku)) return null;
  return getConfiguredEurPrice(product, product.sku && sizeRule(product.sku) ? null : variant);
}

export function hasEurSalePrice(product: PriceProduct) {
  if (product.pricingMode !== 'FIXED' || (product.sku && isCableQuoteOnly(product.sku))) return false;
  if (product.eurSalePrice) return product.eurSalePrice.gt(0);
  return product.currencyCode === 'EUR' && (product.regularPrice === undefined || getEurSalePrice(product) !== null);
}

export function getEstimateDisplayUnit(metadata: Prisma.JsonValue | null | undefined): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const displayUnit = metadata.displayUnit;
  return typeof displayUnit === 'string' && displayUnit.trim() ? displayUnit.trim() : null;
}

export function getEurPriceEstimate(
  product: PriceProduct & PriceEstimateFields,
  variant?: (PriceVariant & PriceEstimateFields) | null,
): EurPriceEstimate | null {
  if (product.sku && isCableQuoteOnly(product.sku)) return null;
  const target = variant ?? product;
  const amount = target.eurPriceEstimate;
  if (!amount || !amount.gt(0)) return null;
  return {
    amount,
    displayUnit: getEstimateDisplayUnit(target.eurPriceEstimateMetadata),
  };
}
