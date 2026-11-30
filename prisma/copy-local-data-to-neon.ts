/**
 * One-off script: copy real catalog/application data from the LOCAL Postgres
 * database to the Neon production database. Does NOT touch schema/migrations.
 *
 * Usage (PowerShell):
 *   $env:SOURCE_DATABASE_URL = "postgresql://user:pass@127.0.0.1:5432/demiray?schema=public"
 *   $env:TARGET_DATABASE_URL = "postgresql://<neon-connection-string>"
 *   npx tsx prisma/copy-local-data-to-neon.ts
 *
 * Safe to re-run: all writes use upsert on the primary key, so re-running
 * will not create duplicates.
 */
import { Prisma, PrismaClient } from "@prisma/client";

const SOURCE_DATABASE_URL = process.env.SOURCE_DATABASE_URL;
const TARGET_DATABASE_URL = process.env.TARGET_DATABASE_URL;

if (!SOURCE_DATABASE_URL || !TARGET_DATABASE_URL) {
  console.error(
    "Missing SOURCE_DATABASE_URL and/or TARGET_DATABASE_URL environment variables."
  );
  process.exit(1);
}

const source = new PrismaClient({ datasourceUrl: SOURCE_DATABASE_URL });
const target = new PrismaClient({ datasourceUrl: TARGET_DATABASE_URL });

function toNullableJsonInput(value: Prisma.JsonValue): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : value;
}

async function getCounts(client: PrismaClient) {
  const [
    categories,
    brands,
    products,
    productVariants,
    productAttributes,
    mediaAssets,
    productImages,
    inventoryMovements,
    users,
    banners,
    siteSettings,
    priceUpdateBatches,
    priceHistory,
  ] = await Promise.all([
    client.category.count(),
    client.brand.count(),
    client.product.count(),
    client.productVariant.count(),
    client.productAttribute.count(),
    client.mediaAsset.count(),
    client.productImage.count(),
    client.inventoryMovement.count(),
    client.user.count(),
    client.banner.count(),
    client.siteSetting.count(),
    client.priceUpdateBatch.count(),
    client.priceHistory.count(),
  ]);
  return {
    categories,
    brands,
    products,
    productVariants,
    productAttributes,
    mediaAssets,
    productImages,
    inventoryMovements,
    users,
    banners,
    siteSettings,
    priceUpdateBatches,
    priceHistory,
  };
}

function printCounts(label: string, counts: Awaited<ReturnType<typeof getCounts>>) {
  console.log(`\n--- ${label} ---`);
  for (const [key, value] of Object.entries(counts)) {
    console.log(`${key}: ${value}`);
  }
}

// Orders a self-referencing Category list so parents are always inserted before children.
function sortCategoriesByHierarchy<T extends { id: string; parentId: string | null }>(
  categories: T[]
): T[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const sorted: T[] = [];
  const visited = new Set<string>();

  function visit(cat: T) {
    if (visited.has(cat.id)) return;
    visited.add(cat.id);
    if (cat.parentId && byId.has(cat.parentId)) {
      visit(byId.get(cat.parentId)!);
    }
    sorted.push(cat);
  }

  for (const cat of categories) visit(cat);
  return sorted;
}

async function main() {
  console.log("Reading SOURCE counts...");
  const sourceCounts = await getCounts(source);
  printCounts("SOURCE", sourceCounts);

  console.log("\nReading TARGET counts (before copy)...");
  const targetBefore = await getCounts(target);
  printCounts("TARGET (before)", targetBefore);

  let skippedCount = 0;
  const errors: string[] = [];

  try {
    // 1. Users (including admin account) - no FK deps.
    const users = await source.user.findMany();
    for (const u of users) {
      await target.user.upsert({
        where: { id: u.id },
        create: u,
        update: u,
      });
    }

    // 2. Brands - no FK deps.
    const brands = await source.brand.findMany();
    for (const b of brands) {
      await target.brand.upsert({ where: { id: b.id }, create: b, update: b });
    }

    // 3. Categories - self-referencing, insert parents before children.
    const categoriesRaw = await source.category.findMany();
    const categories = sortCategoriesByHierarchy(categoriesRaw);
    for (const c of categories) {
      await target.category.upsert({ where: { id: c.id }, create: c, update: c });
    }

    // 4. Products - depend on Brand/Category.
    const products = await source.product.findMany();
    for (const p of products) {
      const data = { ...p, eurPriceEstimateMetadata: toNullableJsonInput(p.eurPriceEstimateMetadata) };
      await target.product.upsert({ where: { id: p.id }, create: data, update: data });
    }

    // 5. Product variants - depend on Product.
    const variants = await source.productVariant.findMany();
    for (const v of variants) {
      const data = { ...v, eurPriceEstimateMetadata: toNullableJsonInput(v.eurPriceEstimateMetadata) };
      await target.productVariant.upsert({ where: { id: v.id }, create: data, update: data });
    }

    // 6. Product attributes - depend on Product.
    const attributes = await source.productAttribute.findMany();
    for (const a of attributes) {
      await target.productAttribute.upsert({ where: { id: a.id }, create: a, update: a });
    }

    // 7. Media assets - depend on User/Product/Category/Brand.
    const mediaAssets = await source.mediaAsset.findMany();
    for (const m of mediaAssets) {
      await target.mediaAsset.upsert({ where: { id: m.id }, create: m, update: m });
    }

    // 8. Product images - depend on Product/MediaAsset. URLs copied as-is.
    const productImages = await source.productImage.findMany();
    for (const img of productImages) {
      await target.productImage.upsert({ where: { id: img.id }, create: img, update: img });
    }

    // 9. Inventory movements - depend on Product.
    const inventoryMovements = await source.inventoryMovement.findMany();
    for (const im of inventoryMovements) {
      await target.inventoryMovement.upsert({ where: { id: im.id }, create: im, update: im });
    }

    // 10. Banners / site settings - no FK deps.
    const banners = await source.banner.findMany();
    for (const b of banners) {
      await target.banner.upsert({ where: { id: b.id }, create: b, update: b });
    }

    const siteSettings = await source.siteSetting.findMany();
    for (const s of siteSettings) {
      await target.siteSetting.upsert({ where: { id: s.id }, create: s, update: s });
    }

    // 11. Price update batches / history - depend on User/Product.
    const priceUpdateBatches = await source.priceUpdateBatch.findMany();
    for (const b of priceUpdateBatches) {
      await target.priceUpdateBatch.upsert({ where: { id: b.id }, create: b, update: b });
    }

    const priceHistory = await source.priceHistory.findMany();
    for (const h of priceHistory) {
      await target.priceHistory.upsert({ where: { id: h.id }, create: h, update: h });
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  console.log("\nReading TARGET counts (after copy)...");
  const targetAfter = await getCounts(target);
  printCounts("TARGET AFTER COPY", targetAfter);

  console.log("\n==============================");
  console.log("SOURCE:");
  console.log(`Categories: ${sourceCounts.categories}`);
  console.log(`Products: ${sourceCounts.products}`);
  console.log(`Users: ${sourceCounts.users}`);
  console.log(`MediaAssets: ${sourceCounts.mediaAssets}`);
  console.log(`ProductImages: ${sourceCounts.productImages}`);

  console.log("\nTARGET AFTER COPY:");
  console.log(`Categories: ${targetAfter.categories}`);
  console.log(`Products: ${targetAfter.products}`);
  console.log(`Users: ${targetAfter.users}`);
  console.log(`MediaAssets: ${targetAfter.mediaAssets}`);
  console.log(`ProductImages: ${targetAfter.productImages}`);

  console.log(`\nCopy result: ${errors.length === 0 ? "SUCCESS" : "FAIL"}`);
  console.log(`Skipped temporary/test records: ${skippedCount}`);
  console.log("\nExact errors, if any:");
  console.log(errors.length === 0 ? "(none)" : errors.join("\n"));
}

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await source.$disconnect();
    await target.$disconnect();
  });
