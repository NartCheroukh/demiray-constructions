'use client';
import type { CategoryNode } from '@/lib/categories';

function flattenCategories(categories: CategoryNode[], depth = 0): Array<{ category: CategoryNode; depth: number }> {
  return categories.flatMap((category) => [
    { category, depth },
    ...flattenCategories(category.children, depth + 1),
  ]);
}

export default function ProductCategoryFields({ categories, categoryId = '', onCategoryChange }: { categories: CategoryNode[]; categoryId?: string; onCategoryChange: (categoryId: string) => void }) {
  return (
    <label>Kategori
      <select name="categoryId" value={categoryId} onChange={(event) => onCategoryChange(event.target.value)}>
        <option value="">Kategori seçin</option>
        {flattenCategories(categories).map(({ category, depth }) => (
          <option key={category.id} value={category.id}>{`${'— '.repeat(depth)}${category.name}`}</option>
        ))}
      </select>
    </label>
  );
}
