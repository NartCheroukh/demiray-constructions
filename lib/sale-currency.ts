import { Prisma } from '@prisma/client';

type PriceProduct = { id?: string; unit?: string; currencyCode: string; pricingMode: string; eurSalePrice?: Prisma.Decimal | null; regularPrice?: number; salePrice?: number | null };
type PriceVariant = { id?: string; eurSalePrice?: Prisma.Decimal | null; price?: number | null; salePrice?: number | null };

// Only this product, variant, unit and price were explicitly confirmed together.
export const confirmedRebarPrice = {
  productId: 'cmuomjk3n000dorul71x2lbtz',
  variantId: 'cmuqxczut0002emsikfhu5gfq',
  unit: 'kg',
  eur: '1.53',
} as const;

export function getEurSalePrice(product: PriceProduct, variant?: PriceVariant | null): Prisma.Decimal | null {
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

export function hasEurSalePrice(product: PriceProduct) {
  if (product.pricingMode !== 'FIXED') return false;
  if (product.eurSalePrice) return product.eurSalePrice.gt(0);
  return product.currencyCode === 'EUR' && (product.regularPrice === undefined || getEurSalePrice(product) !== null);
}
