import { notFound, permanentRedirect } from 'next/navigation';
import CatalogPage from '@/app/urunler/page';
import { prisma } from '@/lib/prisma';
import {
  buildCategoryTree,
  decodeSlugSegment,
  findCategoryPath,
  findCategoryPathByNormalizedSlugs,
  getCategoryHref,
} from '@/lib/categories';
import { slugify } from '@/lib/utils';

function firstQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CategoryRoute(
  props: {
    params: Promise<{ slug: string[] }>;
    searchParams?: Promise<Record<string, string | string[] | undefined>>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  if (
    params.slug.length === 2 &&
    params.slug[0] === 'hirdavat' &&
    params.slug[1] === 'is-guvenligi-ekipmanlari'
  ) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
        query.append(key, item);
      }
    }
    const queryString = query.toString();
    permanentRedirect(`/kategori/is-guvenligi-ekipmanlari${queryString ? `?${queryString}` : ''}`);
  }

  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  const categoryTree = buildCategoryTree(categories);

  const requestedSlugs = params.slug.map(decodeSlugSegment);
  const categoryPath = findCategoryPath(categoryTree, requestedSlugs);
  if (!categoryPath) {
    const renamedPath = findCategoryPathByNormalizedSlugs(categoryTree, requestedSlugs, slugify);
    if (!renamedPath) notFound();
    permanentRedirect(getCategoryHref(renamedPath));
  }

  return CatalogPage({
    searchParams: Promise.resolve({
      ...Object.fromEntries(
        ['q', 'marka', 'min', 'max', 'stok']
          .map((key) => [key, firstQueryValue(searchParams?.[key])] as const)
          .filter((entry): entry is readonly [string, string] => entry[1] !== undefined),
      ),
      kategori: categoryPath[categoryPath.length - 1].slug,
    }),
  });
}
