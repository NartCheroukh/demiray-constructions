// sortOrder = 0 means "unordered": explicitly ordered products (1, 2, ...) come first.
export function orderUnorderedLast<T extends { sortOrder: number; createdAt: Date }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    Number(a.sortOrder === 0) - Number(b.sortOrder === 0) ||
    a.sortOrder - b.sortOrder ||
    b.createdAt.getTime() - a.createdAt.getTime());
}
