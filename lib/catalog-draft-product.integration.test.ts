import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createCatalogDraftProduct } from './catalog-draft-product';
import { connectCatalogTestDatabase } from './catalog-test-database';
import { WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';

const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;

test('creates idempotent inactive product drafts and preserves variant SKU and EUR price', { skip: !databaseUrl }, async () => {
  const client = await connectCatalogTestDatabase(databaseUrl!);
  const suffix = randomUUID();
  const actorId = `draft-product-${suffix}`;
  const categoryId = `draft-category-${suffix}`;
  const importId = `draft-import-${suffix}`;
  const productIds: string[] = [];
  try {
    await client.user.create({ data: { id: actorId, role: 'ADMIN' } });
    await client.category.create({ data: { id: categoryId, name: 'Test category', slug: `draft-category-${suffix}` } });
    await client.catalogImport.create({
      data: { id: importId, fileHash: suffix, fileName: 'draft.xlsx', actorId },
    });

    const makeRow = async (rowNumber: number, sku: string, name: string, price: string | null, variantName: string) => {
      const source: Array<{ value: string | number | null }> = Array.from({ length: 17 }, () => ({ value: null }));
      source[0] = { value: 'Test category' };
      source[2] = { value: sku };
      source[3] = { value: name };
      source[5] = { value: 'adet' };
      source[15] = { value: price ? Number(price) : null };
      source[16] = { value: variantName };
      source.push({ value: WORKBOOK_VALIDATION_VERSION });
      return client.catalogImportRow.create({
        data: {
          importId, rowNumber, sku, normalizedSku: sku, name, categoryLabel: 'Test category', generalName: '',
          categoryId, eurPrice: price, source, issues: [], suggestions: [],
        },
      });
    };

    const quoteRow = await makeRow(1, `QUOTE-${suffix}`, 'Quote-only product', null, '');
    const quoteInput = {
      rowId: quoteRow.id, updatedAt: quoteRow.updatedAt.toISOString(), categoryId,
      sku: quoteRow.sku, productSku: '', name: quoteRow.name, unit: 'adet', variantName: '',
      productPrice: '', price: '', manualPriceApproved: false,
    };
    const quoteDraft = await createCatalogDraftProduct(client, actorId, quoteInput);
    productIds.push(quoteDraft.productId);
    const quote = await client.product.findUniqueOrThrow({ where: { id: quoteDraft.productId }, include: { _count: { select: { images: true } } } });
    assert.equal(quote.isActive, false);
    assert.equal(quote.pricingMode, 'QUOTE_ONLY');
    assert.equal(quote.eurSalePrice, null);
    assert.equal(quote.unit, 'adet');
    assert.equal(quote._count.images, 0);
    assert.equal((await createCatalogDraftProduct(client, actorId, quoteInput)).reused, true);

    const variantRow = await makeRow(2, `VAR-${suffix}`, 'Safety helmet', '25.50', 'M size');
    const variantInput = {
      rowId: variantRow.id, updatedAt: variantRow.updatedAt.toISOString(), categoryId,
      sku: variantRow.sku, productSku: `MAIN-${suffix}`, name: variantRow.name, unit: 'adet',
      variantName: 'M size', productPrice: '', price: '25.50', manualPriceApproved: false,
    };
    const variantDraft = await createCatalogDraftProduct(client, actorId, variantInput);
    productIds.push(variantDraft.productId);
    const product = await client.product.findUniqueOrThrow({ where: { id: variantDraft.productId }, include: { variants: true } });
    assert.equal(product.isActive, false);
    assert.equal(product.sku, `MAIN-${suffix}`);
    assert.equal(product.variants.length, 1);
    assert.equal(product.variants[0].sku, variantRow.sku);
    assert.equal(product.variants[0].eurSalePrice?.toFixed(2), '25.50');
    assert.equal(product.variants[0].isActive, false);
    assert.equal(await client.priceHistory.count({ where: { productId: product.id, variantId: product.variants[0].id, source: 'EXCEL' } }), 1);

    const duplicateRow = await makeRow(3, variantRow.sku, 'Different product', '30.00', '');
    await assert.rejects(() => createCatalogDraftProduct(client, actorId, {
      rowId: duplicateRow.id, updatedAt: duplicateRow.updatedAt.toISOString(), categoryId,
      sku: duplicateRow.sku, productSku: '', name: duplicateRow.name, unit: 'adet',
      variantName: '', productPrice: '', price: '30.00', manualPriceApproved: false,
    }), /SKU katalogda|aynı Excel aktarımında/i);
    assert.equal(await client.product.count({ where: { categoryId } }), 2);
  } finally {
    await client.catalogImport.deleteMany({ where: { id: importId } });
    await client.priceHistory.deleteMany({ where: { actorId } });
    await client.priceUpdateBatch.deleteMany({ where: { actorId } });
    await client.auditLog.deleteMany({ where: { userId: actorId } });
    await client.product.deleteMany({ where: { id: { in: productIds } } });
    await client.category.deleteMany({ where: { id: categoryId } });
    await client.user.deleteMany({ where: { id: actorId } });
    await client.$disconnect();
  }
});
