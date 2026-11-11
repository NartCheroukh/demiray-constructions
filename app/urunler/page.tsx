import Link from 'next/link';
import { Search, SlidersHorizontal } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard from '@/components/store/product-card';
import { orderUnorderedLast } from '@/lib/product-order';
import { buildCategoryTree, findCategoryPathById, getCategoryAndDescendantIds, getCategoryHref, type CategoryNode } from '@/lib/categories';
import LocaleText from '@/components/store/locale-text';

export type CatalogSearchParams = {
  q?: string;
  kategori?: string;
  marka?: string;
  min?: string;
  max?: string;
  stok?: string;
};

function CatalogFilters({
  categories,
  activeRoot,
  selectedCategory,
  selectedBrand,
  brands,
  searchParams,
  query,
}: {
  categories: CategoryNode[];
  activeRoot: CategoryNode | null;
  selectedCategory: CategoryNode | null;
  selectedBrand: string;
  brands: Array<{ id: string; name: string; slug: string }>;
  searchParams: CatalogSearchParams;
  query: string;
}) {
  return (
    <div className="filter-form">
      <h2><SlidersHorizontal size={13} /> Kategoriler</h2>
      <nav className="sidebar-categories" aria-label="Kategoriler">
        <Link className={!selectedCategory ? 'is-current' : ''} href="/urunler"><LocaleText>Tüm Ürünler</LocaleText></Link>
      {categories.map((category) => {
        const isActiveRoot = category.id === activeRoot?.id;
        return (
          <div className="sidebar-category-group" key={category.id}>
            <Link className={isActiveRoot ? 'is-current' : ''} href={getCategoryHref([category])}><LocaleText>{category.name}</LocaleText></Link>
            {isActiveRoot && category.children.length > 0 && (
              <ul className="sidebar-subcategories">
                {category.children.map((child) => (
                  <li key={child.id}>
                    <Link className={selectedCategory?.id === child.id ? 'is-current' : ''} href={getCategoryHref([category, child])}><LocaleText>{child.name}</LocaleText></Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      </nav>

      <form action="/urunler" className="filter-form-fields">
        <input type="hidden" name="q" value={query} />
        <input type="hidden" name="kategori" value={selectedCategory?.slug ?? ''} />
        <details className="catalog-filter-section">
          <summary>Marka</summary>
          <select name="marka" defaultValue={selectedBrand} aria-label="Marka">
            <option value="">Tüm Markalar</option>
            {brands.map((brand) => <option value={brand.slug} key={brand.id} data-no-translate>{brand.name}</option>)}
          </select>
        </details>
        <details className="catalog-filter-section">
          <summary>Fiyat Aralığı (₺)</summary>
          <div className="price-inputs">
            <input name="min" type="number" min="0" placeholder="Min" defaultValue={searchParams.min} aria-label="Minimum fiyat" />
            <input name="max" type="number" min="0" placeholder="Maks" defaultValue={searchParams.max} aria-label="Maksimum fiyat" />
          </div>
        </details>
        <details className="catalog-filter-section">
          <summary>Stok durumu</summary>
          <label className="stock-filter"><input name="stok" type="checkbox" value="1" defaultChecked={searchParams.stok === '1'} /> Stokta olanlar</label>
        </details>
        <button className="filter-submit" type="submit">Filtrele</button>
      </form>
    </div>
  );
}

export default async function CatalogPage({
  searchParams,
}: { searchParams: CatalogSearchParams }) {
  const query = searchParams.q?.trim() ?? '';
  const [categoryRecords, selectedBrand, brands] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true, showInNavigation: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    searchParams.marka ? prisma.brand.findUnique({ where: { slug: searchParams.marka } }) : Promise.resolve(null),
    prisma.brand.findMany({ where: { isActive: true, products: { some: { isActive: true } } }, orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } }),
  ]);
  const categoryTree = buildCategoryTree(categoryRecords).filter((category) => category.children.length > 0);
  const selectedCategoryRecord = searchParams.kategori
    ? categoryRecords.find((category) => category.slug === searchParams.kategori)
    : null;
  const selectedCategoryPath = selectedCategoryRecord
    ? findCategoryPathById(categoryTree, selectedCategoryRecord.id)
    : null;
  if (searchParams.kategori && !selectedCategoryPath) {
    const { notFound } = await import('next/navigation');
    notFound();
  }
  const selectedCategory = selectedCategoryPath?.at(-1) ?? null;
  const activeRoot = selectedCategoryPath?.[0] ?? null;
  const minimumPrice = Number(searchParams.min);
  const maximumPrice = Number(searchParams.max);
  const priceFilter = {
    ...(Number.isFinite(minimumPrice) && searchParams.min ? { gte: minimumPrice } : {}),
    ...(Number.isFinite(maximumPrice) && searchParams.max ? { lte: maximumPrice } : {}),
  };
  const where = {
    isActive: true,
    ...(selectedCategory ? { categoryId: { in: getCategoryAndDescendantIds(selectedCategory) } } : {}),
    ...(selectedBrand ? { brandId: selectedBrand.id } : {}),
    ...(Object.keys(priceFilter).length ? { regularPrice: priceFilter, NOT: [{ sku: { startsWith: 'DEV-' } }, { pricingMode: 'QUOTE_ONLY' as const }] } : {}),
    ...(searchParams.stok === '1' ? { stockQuantity: { gt: 0 } } : {}),
    ...(query ? {
      OR: [
        { name: { contains: query, mode: 'insensitive' as const } },
        { sku: { contains: query, mode: 'insensitive' as const } },
        { variants: { some: { sku: { contains: query, mode: 'insensitive' as const } } } },
        { description: { contains: query, mode: 'insensitive' as const } },
        { brand: { is: { name: { contains: query, mode: 'insensitive' as const } } } },
        { category: { is: { name: { contains: query, mode: 'insensitive' as const } } } },
        { attributes: { some: { OR: [
          { key: { contains: query, mode: 'insensitive' as const } },
          { value: { contains: query, mode: 'insensitive' as const } },
        ] } } },
      ],
    } : {}),
  };
  const [ranked, resultCount] = await Promise.all([
    prisma.product.findMany({ where, select: { id: true, sortOrder: true, createdAt: true } }),
    prisma.product.count({ where }),
  ]);
  const orderedIds = orderUnorderedLast(ranked).map((item) => item.id);
  const loaded = await prisma.product.findMany({ where: { id: { in: orderedIds } }, include: { brand: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] } } });
  const products = orderedIds.flatMap((id) => loaded.filter((product) => product.id === id));
  const title = selectedCategory?.name ?? (query ? 'Arama Sonuçları' : 'Ürünler');
  const filterProps = {
    categories: categoryTree,
    activeRoot,
    selectedCategory,
    selectedBrand: selectedBrand?.slug ?? '',
    brands,
    searchParams,
    query,
  };

  return (
    <div>
      <section className="catalog-intro">
        <div className="container-shell">
          <div className="breadcrumbs">
            <Link href="/"><LocaleText>Anasayfa</LocaleText></Link><span>/</span><Link href="/urunler"><LocaleText>Ürünler</LocaleText></Link>
            {selectedCategoryPath?.map((category, index) => (
              <span className="breadcrumb-part" key={category.id}><span>/</span><Link href={getCategoryHref(selectedCategoryPath.slice(0, index + 1))}><LocaleText>{category.name}</LocaleText></Link></span>
            ))}
            {!selectedCategory && <><span>/</span><strong><LocaleText>{title}</LocaleText></strong></>}
          </div>
          <h1><LocaleText>{title}</LocaleText></h1>
          <p>{resultCount} <LocaleText>ürün listeleniyor</LocaleText></p>
        </div>
      </section>

      <div className="container-shell catalog-layout">
        <section className="catalog-results" aria-label="Ürün sonuçları">
          <div className="catalog-toolbar">
            <div>
              <p className="eyebrow"><span /><LocaleText>İçerik Menüsü</LocaleText></p>
              <Link className="catalog-all-products" href="/urunler"><LocaleText>Tüm Ürünler</LocaleText></Link>
            </div>
            <form action="/urunler" className="catalog-search">
              {selectedCategory && <input type="hidden" name="kategori" value={selectedCategory.slug} />}
              <input name="q" type="search" defaultValue={query} placeholder="Ürün ara..." aria-label="Ürün ara" />
              <button type="submit" aria-label="Ürün ara"><Search size={14} /></button>
            </form>
            <div className="results-count">{resultCount} <LocaleText>ürün</LocaleText></div>
          </div>

          <div className="product-grid catalog-product-grid">
            {products.map((product) => <ProductCard key={product.id} product={product} />)}
            {products.length === 0 && <p className="empty-state"><LocaleText>Filtrelerinize uygun ürün bulunamadı.</LocaleText></p>}
          </div>
        </section>

        <aside className="catalog-sidebar" aria-label="Kategoriler ve filtreler">
          <CatalogFilters {...filterProps} />
        </aside>
        <details className="mobile-catalog-drawer">
          <summary><SlidersHorizontal size={14} /> <LocaleText>Filtreler &amp; Kategoriler</LocaleText></summary>
          <CatalogFilters {...filterProps} />
        </details>
      </div>
    </div>
  );
}
