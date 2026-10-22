'use client';

import { useState } from 'react';
import type { CategoryNode } from '@/lib/categories';

function flattenCategories(categories: CategoryNode[], depth = 0): Array<{ category: CategoryNode; depth: number }> {
  return categories.flatMap((category) => [
    { category, depth },
    ...flattenCategories(category.children, depth + 1),
  ]);
}

export default function ProductCategoryFields({ categories, initialCategoryId = '' }: { categories: CategoryNode[]; initialCategoryId?: string }) {
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  return (
    <label>Kategori
      <select name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        <option value="">Kategori seçin</option>
        {flattenCategories(categories).map(({ category, depth }) => (
          <option key={category.id} value={category.id}>{`${'— '.repeat(depth)}${category.name}`}</option>
        ))}
      </select>
    </label>
  );
}
