import type { Category } from '@prisma/client';

export type CategoryNode = Pick<Category, 'id' | 'name' | 'slug' | 'parentId' | 'sortOrder' | 'showInNavigation'> &
  Partial<Pick<Category, 'isActive' | 'description' | 'seoTitle' | 'seoDescription'>> & {
  children: CategoryNode[];
};

export function buildCategoryTree(categories: Array<Pick<Category, 'id' | 'name' | 'slug' | 'parentId' | 'sortOrder' | 'showInNavigation'>>): CategoryNode[] {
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
  return `/kategori/${path.map((category) => category.slug).join('/')}`;
}

export function findCategoryPathById(tree: CategoryNode[], id: string): CategoryNode[] | null {
  for (const category of tree) {
    if (category.id === id) return [category];
    const nestedPath = findCategoryPathById(category.children, id);
    if (nestedPath) return [category, ...nestedPath];
  }
  return null;
}