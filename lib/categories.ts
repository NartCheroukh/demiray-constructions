import { slugify } from './utils';
import type { Category } from '@prisma/client';

export type CategoryNode = Pick<Category, 'id' | 'name' | 'slug' | 'parentId' | 'sortOrder' | 'showInNavigation'> &
  Partial<Pick<Category, 'isActive' | 'description' | 'seoTitle' | 'seoDescription' | 'skuPrefix'>> & {
  children: CategoryNode[];
};

export function buildCategoryTree(categories: Array<Pick<Category, 'id' | 'name' | 'slug' | 'parentId' | 'sortOrder' | 'showInNavigation'> & Partial<Pick<Category, 'skuPrefix'>>>): CategoryNode[] {
  const nodes = new Map(categories.map((category) => [category.id, { ...category, children: [] as CategoryNode[] }]));
  const roots: CategoryNode[] = [];

  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sort = (items: CategoryNode[]) => {
    items.sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name, 'tr'));
    for (const item of items) sort(item.children);
  };
  sort(roots);
  return roots;
}

export function findCategoryPath(tree: CategoryNode[], slugs: string[]): CategoryNode[] | null {
  const path: CategoryNode[] = [];
  let level = tree;

  for (const slug of slugs) {
    const category = level.find((item) => item.slug === slug);
    if (!category) return null;
    path.push(category);
    level = category.children;
  }

  return path;
}

export function getCategoryAndDescendantIds(category: CategoryNode): string[] {
  return [category.id, ...category.children.flatMap(getCategoryAndDescendantIds)];
}

export function getCategoryHref(path: CategoryNode[]): string {
  if (path[0]?.slug === 'proje-yonetimi') return '/' + path.map(c => encodeURIComponent(c.slug)).join('/');
  return `/kategori/${path.map((category) => encodeURIComponent(category.slug === 'Çelik ankraj & bağlantı elemanları' ? slugify(category.slug) : category.slug)).join('/')}`;
}

export function decodeSlugSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

// Finds a category path whose slugs match the URL after normalisation, so legacy
// non-normalised URLs (e.g. raw Turkish characters or "&") still resolve.
export function findCategoryPathByNormalizedSlugs(
  tree: CategoryNode[],
  slugs: string[],
  normalize: (value: string) => string,
): CategoryNode[] | null {
  const path: CategoryNode[] = [];
  let level = tree;

  for (const slug of slugs) {
    const wanted = normalize(slug);
    const category = wanted ? level.find((item) => normalize(item.slug) === wanted) : undefined;
    if (!category) return null;
    path.push(category);
    level = category.children;
  }

  return path;
}

export function findCategoryPathById(tree: CategoryNode[], id: string): CategoryNode[] | null {
  for (const category of tree) {
    if (category.id === id) return [category];
    const nestedPath = findCategoryPathById(category.children, id);
    if (nestedPath) return [category, ...nestedPath];
  }
  return null;
}