import type { Prisma } from '@prisma/client';

type Db = Prisma.TransactionClient;

// Positive sortOrder values are explicit positions; 0 means "unordered" and sorts last.
export async function nextSortOrder(db: Db, categoryId: string) {
  const { _max } = await db.product.aggregate({ where: { categoryId, sortOrder: { gt: 0 } }, _max: { sortOrder: true } });
  return (_max.sortOrder ?? 0) + 1;
}

export async function normalizeCategoryOrder(db: Db, categoryId: string) {
  const rows = await db.product.findMany({
    where: { categoryId, sortOrder: { gt: 0 } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, sortOrder: true },
  });
  for (const [index, row] of rows.entries()) {
    if (row.sortOrder !== index + 1) await db.product.update({ where: { id: row.id }, data: { sortOrder: index + 1 } });
  }
}
