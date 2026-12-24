import { notFound, permanentRedirect } from 'next/navigation';
import CatalogPage from '@/app/urunler/page';
import { getActiveCategoryRecords } from '@/lib/categories-server';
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

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }) {
  const slugs = (await params).slug.map(decodeSlugSegment);
  const tree = buildCategoryTree(await getActiveCategoryRecords());
  const path = findCategoryPath(tree, slugs) ?? findCategoryPathByNormalizedSlugs(tree, slugs, slugify);
  return path?.length ? { title: path.at(-1)?.name, alternates: { canonical: getCategoryHref(path) } } : {};
}

export default async function CategoryRoute(
  props: {
    params: Promise<{ slug: string[] }>;
    searchParams?: Promise<Record<string, string | string[] | undefined>>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  if (params.slug[0] === 'proje-yonetimi' && params.slug.length <= 2) {
    permanentRedirect('/' + params.slug.join('/'));
  }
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

  const categories = await getActiveCategoryRecords();
  const categoryTree = buildCategoryTree(categories);

  const requestedSlugs = params.slug.map(decodeSlugSegment);
  const categoryPath = findCategoryPath(categoryTree, requestedSlugs)
    ?? findCategoryPathByNormalizedSlugs(categoryTree, requestedSlugs, slugify);
  if (!categoryPath) notFound();
  const canonical = getCategoryHref(categoryPath);
  if (canonical !== '/kategori/' + requestedSlugs.map(s => encodeURIComponent(s)).join('/')) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
    }
    permanentRedirect(canonical + (query.size ? '?' + query.toString() : ''));
  }

  return CatalogPage({
    searchParams: Promise.resolve({
      ...Object.fromEntries(
        ['q', 'marka', 'min', 'max', 'stok', 'sayfa', 'siralama']
          .map((key) => [key, firstQueryValue(searchParams?.[key])] as const)
          .filter((entry): entry is readonly [string, string] => entry[1] !== undefined),
      ),
      kategori: categoryPath[categoryPath.length - 1].slug,
    }),
  });
}
