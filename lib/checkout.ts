import { isEstimateLine } from './estimate-cart';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { cartQuote } from './cart-quote';
import { getEurSalePrice } from './sale-currency';

type Cart = NonNullable<Parameters<typeof cartQuote>[0]>;
type Line = Cart['items'][number];
type CheckoutLine = Line & {
  product: Line['product'] & Parameters<typeof getEurSalePrice>[0] & {
    stockQuantity: number; vatRate: number; _count: { variants: number };
  };
  variant: (NonNullable<Line['variant']> & NonNullable<Parameters<typeof getEurSalePrice>[1]> & { id: string; stock: number }) | null;
};

export function checkout(cart: { id: string; items: CheckoutLine[] } | null) {
  if (cart?.items.some(item => isEstimateLine(item.unitSnapshot))) return null;
  const quote = cartQuote(cart);
  if (!cart || !quote) return null;
  const items: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] = [];
  const quantities = new Map<string, number>();
  let total = new Prisma.Decimal(0);
  for (const { product, variant, variantId, quantity } of cart.items) {
    if ((variant?.id ?? null) !== variantId || (!variant && product._count.variants)) return null;
    const key = JSON.stringify([product.id, variantId]);
    const count = (quantities.get(key) ?? 0) + quantity;
    if (count > (variant?.stock ?? product.stockQuantity)) return null;
    quantities.set(key, count);
    const price = getEurSalePrice(product, variant);
    if (!price?.isFinite()) return null;
    const subtotal = price.mul(quantity).toDecimalPlaces(2);
    if (!subtotal.gt(0)) return null;
    total = total.plus(subtotal);
    items.push({
      productId: product.id, name: product.name, sku: variant?.sku || product.sku,
      variantSnapshot: variant?.name ?? null, unitSnapshot: product.unit,
      vatRateSnapshot: product.vatRate, quantity, currencyCode: 'EUR',
      price: price.toNumber(), subtotal: subtotal.toNumber(),
    });
  }
  const digest = createHash('sha256').update(JSON.stringify([quote.digest, items, cart.items.map(i => i.variantId)])).digest('hex');
  return { digest, items, total: total.toNumber() };
}
