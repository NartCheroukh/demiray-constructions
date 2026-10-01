'use client';

import { useState } from 'react';
import type { CategoryNode } from '@/lib/categories';

export default function ProductCategoryFields({ categories, initialMainId = '', initialSubcategoryId = '' }: { categories: CategoryNode[]; initialMainId?: string; initialSubcategoryId?: string }) {
  const [mainId, setMainId] = useState(initialMainId);
  const activeMain = categories.find((category) => category.id === mainId);
  return <>
    <label>Ana Kategori<select name="mainCategoryId" value={mainId} onChange={(event) => setMainId(event.target.value)}><option value="">Ana kategori seçin</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <label>Alt Kategori<select name="categoryId" defaultValue={initialSubcategoryId} key={mainId}><option value="">Alt kategori seçin</option>{activeMain?.children.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}</select></label>
  </>;
}
