import { validWorkwearCart } from './workwear';
import { estimateLineUnit, isEstimateLine, type EstimateFields } from './estimate-cart';
import { createHash } from 'node:crypto';
import { cartUnitMatches, isStockUnitCompatible } from './sale-unit';
import { isCableQuoteOnly } from './cable-options';

type Line = {
  id: string; quantity: number; variantId: string | null; unitSnapshot: string | null;
  product: EstimateFields & { id: string; name: string; sku: string; unit: string; stockUnit: string | null; isActive: boolean };
  variant: (EstimateFields & { productId: string; name: string; sku: string | null; isActive: boolean }) | null;
};

export function cartQuote(cart: { id: string; items: Line[] } | null) {
  if (!cart?.items.length || !validWorkwearCart(cart.items)) return null;
  const lines: string[] = [];
  for (const item of cart.items) {
    const { product, variant, variantId, quantity, unitSnapshot } = item;
    const label = [product.name, variant?.name].filter(Boolean).join(' / ');
    if (isEstimateLine(unitSnapshot)) {
      const unit = estimateLineUnit(item);
      if (!unit || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return null;
      lines.push(`${label} [${variant?.sku || product.sku}] × ${quantity} ${unit} (fiyat ve stok teyidi)`);
      continue;
    }
    if (!product.isActive || product.sku.startsWith('DEV-') || isCableQuoteOnly(product.sku) ||
        (variantId && (!variant?.isActive || variant.productId !== product.id)) ||
        !cartUnitMatches(product.unit, unitSnapshot) || !isStockUnitCompatible(product.unit, product.stockUnit) ||
        !Number.isSafeInteger(quantity) || quantity < 1) return null;
    lines.push(`${label} [${variant?.sku || product.sku}] × ${quantity} ${product.unit}`);
  }
  const digest = createHash('sha256').update(JSON.stringify([cart.id, cart.items.map(i => i.id), lines])).digest('hex');
  return { digest, lines };
}
