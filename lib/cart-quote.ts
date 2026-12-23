import { createHash } from 'node:crypto';
import { cartUnitMatches, isStockUnitCompatible } from './sale-unit';
import { isCableQuoteOnly } from './cable-options';

type Line = {
  id: string; quantity: number; variantId: string | null; unitSnapshot: string | null;
  product: { id: string; name: string; sku: string; unit: string; stockUnit: string | null; isActive: boolean };
  variant: { productId: string; name: string; sku: string | null; isActive: boolean } | null;
};

export function cartQuote(cart: { id: string; items: Line[] } | null) {
  if (!cart?.items.length) return null;
  const lines: string[] = [];
  for (const { product, variant, variantId, quantity, unitSnapshot } of cart.items) {
    if (!product.isActive || product.sku.startsWith('DEV-') || isCableQuoteOnly(product.sku) ||
        (variantId && (!variant?.isActive || variant.productId !== product.id)) ||
        !cartUnitMatches(product.unit, unitSnapshot) || !isStockUnitCompatible(product.unit, product.stockUnit) ||
        !Number.isSafeInteger(quantity) || quantity < 1) return null;
    const label = [product.name, variant?.name].filter(Boolean).join(' / ');
    lines.push(`${label} [${variant?.sku || product.sku}] × ${quantity} ${product.unit}`);
  }
  const digest = createHash('sha256').update(JSON.stringify([cart.id, cart.items.map(i => i.id), lines])).digest('hex');
  return { digest, lines };
}
