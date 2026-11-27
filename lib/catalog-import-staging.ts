import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { importSku, normalizeSku, WORKBOOK_VALIDATION_VERSION } from './catalog-workbook';
import { matchCatalogRows } from './catalog-match';

type PreviewRow = ReturnType<typeof matchCatalogRows>[number];

const MATCHING_VERSION = 'catalog-id-matching-v2';

export async function stageCatalogImport(
  client: PrismaClient,
  input: { file: Buffer; fileName: string; actorId: string; rows: PreviewRow[] },
) {
  const mapping = input.rows.map((row) => ({ sheet: row.sheet ?? '', headerRow: row.headerRow ?? 1, columns: Object.entries(row.columns ?? {}).sort(([a], [b]) => a.localeCompare(b)) }));
  const fileHash = createHash('sha256').update(WORKBOOK_VALIDATION_VERSION).update(MATCHING_VERSION).update(JSON.stringify(mapping)).update(input.file).digest('hex');
  const previous = await client.catalogImport.findUnique({ where: { fileHash }, select: { id: true } });
  if (previous) return { id: previous.id, reused: true };
  try {
    const result = await client.$transaction(async (transaction) => {
      const batch = await transaction.catalogImport.create({
        data: { fileHash, fileName: input.fileName.slice(0, 255), actorId: input.actorId },
        select: { id: true },
      });
      for (let start = 0; start < input.rows.length; start += 500) {
        await transaction.catalogImportRow.createMany({
          data: input.rows.slice(start, start + 500).map((row) => ({
            importId: batch.id,
            rowNumber: row.row,
            sku: row.sku,
            normalizedSku: normalizeSku(importSku(row.sku)),
            name: row.name,
            categoryLabel: row.category,
            generalName: row.generalName,
            eurPrice: row.price,
            source: [...row.source, { value: WORKBOOK_VALIDATION_VERSION, sheet: row.sheet ?? '', excelRow: row.excelRow ?? row.row, headerRow: row.headerRow ?? 1, columns: row.columns ?? {} }],
            issues: row.issues,
            suggestions: row.nameCandidates,
            matchProductId: row.match?.productId ?? null,
            matchVariantId: row.match?.variantId ?? null,
          })),
        });
      }
      return batch;
    }, { timeout: 60000, maxWait: 10000 });
    return { id: result.id, reused: false };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const concurrent = await client.catalogImport.findUnique({ where: { fileHash }, select: { id: true } });
      if (concurrent) return { id: concurrent.id, reused: true };
    }
    throw error;
  }
}
