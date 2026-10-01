import { notFound } from 'next/navigation';
import CatalogPage from '@/app/urunler/page';
import { prisma } from '@/lib/prisma';
import { buildCategoryTree, findCategoryPath } from '@/lib/categories';

export default async function CategoryRoute({ params }: { params: { slug: string[] } }) {
  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  const categoryPath = findCategoryPath(buildCategoryTree(categories), params.slug);
  if (!categoryPath) notFound();

  return CatalogPage({ searchParams: { kategori: categoryPath[categoryPath.length - 1].slug } });
}
