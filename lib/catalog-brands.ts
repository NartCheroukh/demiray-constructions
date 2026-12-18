import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { slugify } from './utils';

export function normalizeCatalogBrandName(value: string) {
  return value.trim().replace(/\s+/g, ' ').normalize('NFC').slice(0, 80);
}

export function splitCatalogBrandNames(value: string) {
  const names: string[] = [];
  for (const plusPart of value.split('+')) {
    const part = normalizeCatalogBrandName(plusPart);
    if (!part) continue;
    if (/[\p{L}]-[\p{L}]/u.test(part) && !/\d/.test(part)) {
      for (const hyphenPart of part.split('-')) {
        const name = normalizeCatalogBrandName(hyphenPart);
        if (name) names.push(name);
      }
    } else {
      names.push(part);
    }
  }
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.toLocaleUpperCase('tr-TR');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getWorkbookBrandNames(source: unknown) {
  if (!Array.isArray(source) || typeof source[4] !== 'object' || source[4] === null) return '';
  const value = (source[4] as { value?: unknown }).value;
  return typeof value === 'string' ? normalizeCatalogBrandName(value) : '';
}

export async function ensureCatalogBrands(
  tx: Prisma.TransactionClient,
  sourceValue: string,
) {
  const names = splitCatalogBrandNames(sourceValue);
  if (!names.length) return null;
  const ids: string[] = [];
  for (const name of names) {
    const existing = await tx.brand.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    const baseSlug = slugify(name).slice(0, 120) || 'marka';
    let slug = baseSlug;
    if (await tx.brand.findUnique({ where: { slug }, select: { id: true } })) {
      slug = `${baseSlug}-${randomUUID().slice(0, 8)}`;
    }
    const created = await tx.brand.create({
      data: { name, slug, isActive: true },
      select: { id: true },
    });
    ids.push(created.id);
  }
  return { names, primaryId: ids[0], brandIds: ids };
}

export async function ensureCatalogBrandNames(
  tx: Prisma.TransactionClient,
  names: readonly string[],
) {
  const uniqueNames = [...new Map(names.map((name) => [normalizeCatalogBrandName(name).toLocaleUpperCase('tr-TR'), normalizeCatalogBrandName(name)])).values()];
  if (!uniqueNames.length) return new Map<string, { id: string; name: string }>();

  const existing = await tx.brand.findMany({
    where: { OR: uniqueNames.map((name) => ({ name: { equals: name, mode: 'insensitive' as const } })) },
    select: { id: true, name: true },
  });
  const existingByKey = new Map(existing.map((brand) => [brand.name.toLocaleUpperCase('tr-TR'), brand]));
  const missing = uniqueNames.filter((name) => !existingByKey.has(name.toLocaleUpperCase('tr-TR')));
  if (missing.length) {
    await tx.brand.createMany({
      data: missing.map((name) => ({
        name,
        slug: `${slugify(name).slice(0, 120) || 'marka'}-${randomUUID().slice(0, 8)}`,
        isActive: true,
      })),
      skipDuplicates: true,
    });
  }
  const saved = await tx.brand.findMany({
    where: { OR: uniqueNames.map((name) => ({ name: { equals: name, mode: 'insensitive' as const } })) },
    select: { id: true, name: true },
  });
  return new Map(saved.map((brand) => [brand.name.toLocaleUpperCase('tr-TR'), brand]));
}

export async function applyCatalogBrands(
  client: PrismaClient,
  actorId: string,
  importId: string,
  runId: string,
  rowIds: readonly string[],
) {
  if (!rowIds.length) return { assigned: 0, failure: null as string | null };
  try {
    return await client.$transaction(async (tx) => {
      const rows = await tx.catalogImportRow.findMany({
        where: { importId, id: { in: [...rowIds] }, status: 'PENDING', matchProductId: { not: null } },
        select: { id: true, matchProductId: true, source: true },
      });
      const productIds = [...new Set(rows.flatMap((row) => row.matchProductId ? [row.matchProductId] : []))];
      if (!productIds.length) return { assigned: 0, failure: null as string | null };
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, brandId: true, brand: { select: { name: true } } },
      });
      const productById = new Map(products.map((product) => [product.id, product]));
      let assigned = 0;
      for (const row of rows) {
        if (!row.matchProductId) continue;
        const sourceBrand = getWorkbookBrandNames(row.source);
        if (!sourceBrand) continue;
        const brand = await ensureCatalogBrands(tx, sourceBrand);
        if (!brand) continue;
        const product = productById.get(row.matchProductId);
        if (!product) continue;
        if (product.brandId === brand.primaryId) continue;
        const updated = await tx.product.updateMany({
          where: { id: product.id, brandId: product.brandId },
          data: { brandId: brand.primaryId },
        });
        if (updated.count !== 1) throw new Error('Ürün başka bir işlemle değiştirildi.');
        product.brandId = brand.primaryId;
        assigned += 1;
        await tx.auditLog.create({
          data: {
            userId: actorId,
            action: 'catalog_brand_assigned',
            entity: 'Product',
            entityId: product.id,
            metadata: JSON.stringify({
              importId,
              rowId: row.id,
              productId: product.id,
              brandId: brand.primaryId,
              brandNames: brand.names,
              runId,
            }),
          },
        });
      }
      return { assigned, failure: null as string | null };
    }, { maxWait: 10000, timeout: 30000 });
  } catch (error) {
    return { assigned: 0, failure: error instanceof Error ? error.message : 'Markalar uygulanamadı.' };
  }
}

