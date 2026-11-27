import type { PrismaClient } from '@prisma/client';
import { getEurSalePrice } from './sale-currency';

export const SNAPSHOT_COLUMNS = [
  'type', 'id', 'product_id', 'sku', 'name', 'category', 'active', 'stock', 'pricing_mode', 'currency', 'regular_price', 'sale_price',
  'eur_sale_price', 'variant_price', 'variant_sale_price', 'variant_eur_price', 'image_count', 'price_history_count', 'storefront_state',
] as const;

export type SnapshotRow = Record<(typeof SNAPSHOT_COLUMNS)[number], string>;

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

export async function buildSnapshot(client: PrismaClient): Promise<SnapshotRow[]> {
  const products = await client.product.findMany({
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true, name: true, sku: true, isActive: true, stockQuantity: true, pricingMode: true, currencyCode: true, regularPrice: true, salePrice: true, eurSalePrice: true,
      category: { select: { name: true } }, _count: { select: { images: true, priceHistory: true } },
      variants: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true, isActive: true, stock: true } },
    },
  });
  const rows: SnapshotRow[] = [];
  for (const product of products) {
    const state = (eur: unknown, quote: boolean) => (eur ? 'EUR fiyatı var' : quote ? 'Teklif modu' : 'Teklif (EUR yok)');
    rows.push({
      type: 'product', id: product.id, product_id: product.id, sku: product.sku, name: product.name, category: product.category?.name ?? '', active: text(product.isActive),
      stock: text(product.stockQuantity), pricing_mode: product.pricingMode, currency: product.currencyCode, regular_price: text(product.regularPrice), sale_price: text(product.salePrice),
      eur_sale_price: product.eurSalePrice?.toFixed(2) ?? '', variant_price: '', variant_sale_price: '', variant_eur_price: '', image_count: text(product._count.images),
      price_history_count: text(product._count.priceHistory), storefront_state: state(getEurSalePrice(product), product.pricingMode !== 'FIXED'),
    });
    for (const variant of product.variants) {
      rows.push({
        type: 'variant', id: variant.id, product_id: product.id, sku: variant.sku ?? '', name: `${product.name} · ${variant.name}`, category: product.category?.name ?? '', active: text(variant.isActive),
        stock: text(variant.stock), pricing_mode: product.pricingMode, currency: product.currencyCode, regular_price: '', sale_price: '', eur_sale_price: '',
        variant_price: text(variant.price), variant_sale_price: text(variant.salePrice), variant_eur_price: variant.eurSalePrice?.toFixed(2) ?? '', image_count: '', price_history_count: '',
        storefront_state: state(getEurSalePrice(product, variant), product.pricingMode !== 'FIXED'),
      });
    }
  }
  return rows;
}

const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;

export function toCsv<T extends Record<string, string>>(rows: T[], columns: readonly string[]) {
  return `\ufeff${[columns.map(quote).join(','), ...rows.map((row) => columns.map((column) => quote(row[column] ?? '')).join(','))].join('\r\n')}\r\n`;
}

export function toSpreadsheetCsv<T extends Record<string, string>>(rows: T[], columns: readonly string[]) {
  const safe = rows.map((row) => Object.fromEntries(columns.map((column) => {
    const value = row[column] ?? '';
    return [column, /^[\t\r\n]/.test(value) || /^[\s\u0000-\u001f\u007f]*[=+\-@]/u.test(value) ? `'${value}` : value];
  })));
  return toCsv(safe, columns);
}

export function parseCsv(input: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  const source = input.replace(/^\ufeff/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field); field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else field += char;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some((value) => value !== '')) rows.push(row); }
  const [header, ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((name, index) => [name, values[index] ?? ''])));
}

const number = (value: string | undefined) => (value === undefined || value === '' ? '' : String(Number(value)));

export const COMPARISON_COLUMNS = [
  'type', 'id', 'sku_before', 'sku_after', 'name', 'try_before', 'try_after', 'eur_before', 'eur_after', 'changes', 'storefront_after',
] as const;

export type ComparisonRow = Record<(typeof COMPARISON_COLUMNS)[number], string>;

export function compareSnapshots(before: Array<Record<string, string>>, after: Array<Record<string, string>>) {
  const beforeById = new Map(before.map((row) => [row.id, row]));
  const afterById = new Map(after.map((row) => [row.id, row]));
  const summary = {
    before: before.length, after: after.length, added: 0, removed: 0, unchanged: 0, eurAdded: 0, eurUpdated: 0, eurRemoved: 0, skuChanged: 0,
    tryChanged: 0, otherChanged: 0, imageCountChanged: 0, priceHistoryDelta: 0, activeWithoutEurAfter: 0, productsWithEurAfter: 0, variantsWithEurAfter: 0,
  };
  const rows: ComparisonRow[] = [];
  for (const id of new Set([...beforeById.keys(), ...afterById.keys()])) {
    const b = beforeById.get(id);
    const a = afterById.get(id);
    const row = a ?? b!;
    const isVariant = row.type === 'variant';
    const changes: string[] = [];
    const tryOf = (r: Record<string, string> | undefined) => (r ? (isVariant ? `${r.variant_price ?? ''}/${r.variant_sale_price ?? ''}` : `${r.regular_price ?? ''}/${r.sale_price ?? ''}`) : '');
    const eurOf = (r: Record<string, string> | undefined) => (r ? (isVariant ? r.variant_eur_price : r.eur_sale_price) ?? '' : '');
    if (!b) { summary.added += 1; changes.push('KAYIT EKLENDİ'); }
    else if (!a) { summary.removed += 1; changes.push('KAYIT SİLİNDİ'); }
    else {
      const tryChanged = ['regular_price', 'sale_price', 'variant_price', 'variant_sale_price'].some((key) => number(b[key]) !== number(a[key]));
      if (tryChanged) { summary.tryChanged += 1; changes.push('TRY FİYATI DEĞİŞTİ'); }
      const other = ['name', 'category', 'active', 'stock', 'pricing_mode', 'currency', 'product_id'].filter((key) => b[key] !== undefined && a[key] !== undefined && b[key] !== a[key]);
      if (other.length) { summary.otherChanged += 1; changes.push(`DİĞER ALAN: ${other.join(',')}`); }
      if ((b.sku ?? '') !== (a.sku ?? '')) { summary.skuChanged += 1; changes.push('SKU değişti'); }
      const eurBefore = number(eurOf(b));
      const eurAfter = number(eurOf(a));
      if (eurBefore !== eurAfter) {
        if (!eurBefore) { summary.eurAdded += 1; changes.push('EUR eklendi'); }
        else if (!eurAfter) { summary.eurRemoved += 1; changes.push('EUR kaldırıldı'); }
        else { summary.eurUpdated += 1; changes.push('EUR güncellendi'); }
      }
      if (b.image_count !== undefined && b.image_count !== '' && a.image_count !== undefined && b.image_count !== a.image_count) { summary.imageCountChanged += 1; changes.push('GÖRSEL SAYISI DEĞİŞTİ'); }
      if (b.price_history_count && a.price_history_count) summary.priceHistoryDelta += Number(a.price_history_count) - Number(b.price_history_count);
      if (!changes.length) summary.unchanged += 1;
    }
    if (a) {
      if (a.type === 'product' && a.eur_sale_price) summary.productsWithEurAfter += 1;
      if (a.type === 'variant' && a.variant_eur_price) summary.variantsWithEurAfter += 1;
      if (a.type === 'product' && a.active === 'true' && a.storefront_state && a.storefront_state !== 'EUR fiyatı var') summary.activeWithoutEurAfter += 1;
    }
    rows.push({
      type: row.type, id, sku_before: b?.sku ?? '', sku_after: a?.sku ?? '', name: row.name, try_before: tryOf(b), try_after: tryOf(a),
      eur_before: eurOf(b), eur_after: eurOf(a), changes: changes.join('; ') || 'Değişmedi', storefront_after: a?.storefront_state ?? '',
    });
  }
  return { rows, summary };
}
