import { buildCategoryTree, type CategoryNode } from '@/lib/categories';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin-access';
import { saveCategory, toggleCategoryActive } from './actions';

function CategoryRows({
  categories,
  allCategories,
  counts,
  depth = 0,
}: {
  categories: CategoryNode[];
  allCategories: CategoryNode[];
  counts: Map<string, number>;
  depth?: number;
}) {
  return categories.map((category) => (
    <div className="admin-category-record" key={category.id}>
      <div className="admin-category-row" style={{ paddingLeft: `${12 + depth * 16}px` }}>
        <div className="admin-category-name">
          <span className="admin-category-marker" />
          <span><strong>{category.name}</strong><small>{category.slug} · SKU: {category.skuPrefix ?? 'Kod atanmalı'} · {counts.get(category.id) ?? 0} ürün</small></span>
        </div>
        <div className="admin-category-row-actions">
          <span className={category.showInNavigation ? 'admin-visibility is-visible' : 'admin-visibility'}>
            {category.showInNavigation ? 'Menüde' : 'Gizli'}
          </span>
          <form action={toggleCategoryActive}>
            <input type="hidden" name="id" value={category.id} />
            <button className={category.isActive ? 'admin-status-button is-active' : 'admin-status-button'} type="submit">
              {category.isActive ? 'Aktif' : 'Pasif'}
            </button>
          </form>
          <details className="admin-category-edit">
            <summary>Düzenle</summary>
            <form action={saveCategory} className="admin-category-form">
              <input type="hidden" name="id" value={category.id} />
              <label>Ad<input name="name" defaultValue={category.name} required minLength={2} maxLength={120} /></label>
              <label>Slug<input name="slug" defaultValue={category.slug} required maxLength={140} /></label>
              <label>Ürün kodu kısaltması<input name="skuPrefix" defaultValue={category.skuPrefix ?? ''} required pattern="[A-Z0-9]{1,8}" maxLength={8} placeholder="Örn. BW" /></label>
              <label>Üst kategori
                <select name="parentId" defaultValue={category.parentId ?? ''}>
                  <option value="">Ana kategori</option>
                  {allCategories.filter((option) => option.id !== category.id).map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </select>
              </label>
              <label>Sıra<input name="sortOrder" type="number" min="0" defaultValue={category.sortOrder} /></label>
              <label className="admin-category-wide">Açıklama<textarea name="description" defaultValue={category.description ?? ''} rows={3} /></label>
              <label className="admin-category-wide">SEO başlığı<input name="seoTitle" defaultValue={category.seoTitle ?? ''} maxLength={160} /></label>
              <label className="admin-category-wide">SEO açıklaması<textarea name="seoDescription" defaultValue={category.seoDescription ?? ''} rows={2} maxLength={320} /></label>
              <div className="admin-category-checks">
                <label><input name="isActive" type="checkbox" defaultChecked={category.isActive} /> Aktif</label>
                <label><input name="showInNavigation" type="checkbox" defaultChecked={category.showInNavigation} /> Menüde göster</label>
              </div>
              <button className="admin-action-button" type="submit">Değişiklikleri Kaydet</button>
            </form>
          </details>
        </div>
      </div>
      {category.children.length > 0 && <CategoryRows categories={category.children} allCategories={allCategories} counts={counts} depth={depth + 1} />}
    </div>
  ));
}

export default async function AdminCategoriesPage(props: { searchParams?: Promise<{ hata?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { products: true } } },
  });
  const categoryTree = buildCategoryTree(categories);
  const counts = new Map(categories.map((category) => [category.id, category._count.products]));

  return (
    <div className="admin-dashboard admin-categories-page">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />KATALOG YÖNETİMİ</p><h1>Kategoriler</h1></div>
        <span>{categories.length} kategori</span>
      </header>
      {searchParams?.hata === 'sku-cakismasi' && <p className="admin-order-error" role="alert">Bu kısaltma başka bir kategoride kullanılıyor. Her kategoriye benzersiz bir ürün kodu kısaltması verin.</p>}

      <section className="admin-panel admin-category-create-panel">
        <header className="admin-panel-heading"><div><h2>Yeni Kategori</h2><p>Mevcut ağaçta yeni kategori oluşturun.</p></div></header>
        <form action={saveCategory} className="admin-category-form admin-category-create-form">
          <label>Ad<input name="name" placeholder="Kategori adı" required minLength={2} maxLength={120} /></label>
          <label>Slug<input name="slug" placeholder="Otomatik oluşturulur" maxLength={140} /></label>
          <label>Ürün kodu kısaltması<input name="skuPrefix" maxLength={8} pattern="[A-Z0-9]{1,8}" placeholder="Otomatik oluşturulur" /></label>
          <label>Üst kategori
            <select name="parentId" defaultValue="">
              <option value="">Ana kategori</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>Sıra<input name="sortOrder" type="number" min="0" defaultValue="0" /></label>
          <label className="admin-category-wide">Açıklama<textarea name="description" rows={2} maxLength={2000} /></label>
          <label className="admin-category-wide">SEO başlığı<input name="seoTitle" maxLength={160} /></label>
          <label className="admin-category-wide">SEO açıklaması<textarea name="seoDescription" rows={2} maxLength={320} /></label>
          <div className="admin-category-checks">
            <label><input name="isActive" type="checkbox" defaultChecked /> Aktif</label>
            <label><input name="showInNavigation" type="checkbox" defaultChecked /> Menüde göster</label>
          </div>
          <button className="admin-action-button" type="submit">Kategori Oluştur</button>
        </form>
      </section>

      <section className="admin-panel admin-category-tree-panel">
        <header className="admin-panel-heading"><div><h2>Kategori Ağacı</h2><p>Ürünler ve menü hiyerarşisi canlı veritabanından yüklenir.</p></div></header>
        <div className="admin-category-tree">
          <CategoryRows categories={categoryTree} allCategories={categoryTree.flatMap(function flatten(category): CategoryNode[] { return [category, ...category.children.flatMap(flatten)]; })} counts={counts} />
        </div>
      </section>
    </div>
  );
}
