import { Prisma } from '@prisma/client';

type PriceProduct = { currencyCode: string; pricingMode: string; eurSalePrice?: Prisma.Decimal | null; regularPrice?: number; salePrice?: number | null };
type PriceVariant = { eurSalePrice?: Prisma.Decimal | null; price?: number | null; salePrice?: number | null };

export function getEurSalePrice(product: PriceProduct, variant?: PriceVariant | null): Prisma.Decimal | null {
  if (product.pricingMode !== 'FIXED') return null;
  const explicit = variant ? variant.eurSalePrice : product.eurSalePrice;
  if (explicit) return explicit.gt(0) ? explicit : null;
  if (product.currencyCode !== 'EUR') return null;
  const legacy = variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice);
  if (legacy == null) return null;
  return Number.isFinite(legacy) && legacy > 0 ? new Prisma.Decimal(legacy.toString()) : null;
}

export function hasEurSalePrice(product: PriceProduct) {
  if (product.pricingMode !== 'FIXED') return false;
  if (product.eurSalePrice) return product.eurSalePrice.gt(0);
  return product.currencyCode === 'EUR' && (product.regularPrice === undefined || getEurSalePrice(product) !== null);
}
