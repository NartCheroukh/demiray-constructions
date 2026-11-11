export type ProformaCalculationItem = {
  name: string;
  sku: string;
  variant: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: number | null;
};

function toCents(value: number) {
  return Math.round(value * 100);
}

export function calculateProformaTotals(input: {
  items: ProformaCalculationItem[];
  discountAmount: number;
  shippingAmount: number;
}) {
  const itemCents = input.items.map((item) => Math.round(toCents(item.unitPrice) * item.quantity));
  const subtotalCents = itemCents.reduce((sum, amount) => sum + amount, 0);
  const discountCents = toCents(input.discountAmount);
  if (discountCents > subtotalCents) throw new Error('İndirim ara toplamı aşamaz.');

  let allocatedDiscount = 0;
  let allocatedTax = 0;
  const items = input.items.map((item, index) => {
    const itemSubtotalCents = itemCents[index];
    const itemDiscountCents = index === input.items.length - 1
      ? discountCents - allocatedDiscount
      : (subtotalCents === 0 ? 0 : Math.round(discountCents * itemSubtotalCents / subtotalCents));
    allocatedDiscount += itemDiscountCents;
    const itemTaxCents = Math.round((itemSubtotalCents - itemDiscountCents) * (item.vatRate ?? 0) / 100);
    allocatedTax += itemTaxCents;
    return {
      ...item,
      subtotal: itemSubtotalCents / 100,
      taxAmount: itemTaxCents / 100,
    };
  });

  const shippingCents = toCents(input.shippingAmount);
  return {
    items,
    subtotal: subtotalCents / 100,
    discountAmount: discountCents / 100,
    taxAmount: allocatedTax / 100,
    shippingAmount: shippingCents / 100,
    total: (subtotalCents - discountCents + allocatedTax + shippingCents) / 100,
  };
}
