import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import { buildCategoryTree, getCategoryHref, type CategoryNode } from '@/lib/categories';
import { projectPageSlugs } from '@/lib/project-pages';
import { getProductHref } from '@/lib/product-links';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, products] = await Promise.all([
    getActiveCategoryRecords(),
    prisma.product.findMany({
      where: { isActive: true, sku: { not: { startsWith: 'DEV-' } } },
      select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' },
    }),
  ]);
  const origin = 'https://demiraytedarik.com';
  const paths = new Set(['/', '/urunler', '/proje-yonetimi', ...projectPageSlugs.map(slug => '/proje-yonetimi/' + slug)]);
  function visit(nodes: CategoryNode[], parents: CategoryNode[] = []) {
    for (const node of nodes) {
      if (!node.showInNavigation || node.slug === 'proje-yonetimi') continue;
      const path = [...parents, node];
      paths.add(getCategoryHref(path));
      visit(node.children, path);
    }
  }
  visit(buildCategoryTree(categories).filter(root => root.children.length));
  return [
    ...Array.from(paths, path => ({ url: origin + path })),
    ...products.map(p => ({ url: origin + getProductHref(p.slug), lastModified: p.updatedAt })),
  ];
}
