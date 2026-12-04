import { cache } from 'react';
import { prisma } from '@/lib/prisma';

export type ActiveCategoryRecord = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
  showInNavigation: boolean;
};

// One category read per request: header, footer, navigation and catalog pages all
// derive their views (trees, roots, nav subsets) from this deduplicated list.
export const getActiveCategoryRecords = cache(async (): Promise<ActiveCategoryRecord[]> =>
  prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, parentId: true, sortOrder: true, showInNavigation: true },
  }),
);
