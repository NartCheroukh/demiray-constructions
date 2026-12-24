import { catalogParams } from '@/lib/storefront-navigation';
import Link from 'next/link';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import ProductCard, { productCardSelect } from '@/components/store/product-card';
import { orderUnorderedLast } from '@/lib/product-order';
import { buildCategoryTree, findCategoryPathById, getCategoryAndDescendantIds, getCategoryHref, type CategoryNode } from '@/lib/categories';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import LocaleText from '@/components/store/locale-text';
import CatalogArchitecturalBackground from '@/components/store/catalog-architectural-background';
import { confirmedRebarPrice } from '@/lib/sale-currency';
import { formatBrandName } from '@/lib/product-card-brands';
import { cableProductSku } from '@/lib/cable-options';
import { searchCatalog } from '@/lib/catalog-search-server';

export type CatalogSearchParams = {
  q?: string;
  sayfa?: string;
  kategori?: string;
  marka?: string;
  min?: string;
  max?: string;
  stok?: string;
  siralama?: string;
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
  const resetParams = new URLSearchParams();
  if (query) resetParams.set('q', query);
  if (selectedCategory) resetParams.set('kategori', selectedCategory.slug);
  const resetHref = resetParams.size ? `/urunler?${resetParams.toString()}` : '/urunler';

  return (
    <div className="filter-form">
      <h2><SlidersHorizontal size={15} /><LocaleText>Filtreler</LocaleText></h2>
      <nav className="sidebar-categories" aria-label="Kategoriler">
        <Link className={!selectedCategory ? 'is-current' : ''} href="/urunler"><LocaleText>Tüm Ürünler</LocaleText></Link>
        {categories.map((category) => {
          const isActiveRoot = category.id === activeRoot?.id;
          return (
            <div className="sidebar-category-group" key={category.id}>
              <Link className={isActiveRoot ? 'is-current' : ''} href={getCategoryHref([category])}><LocaleText>{category.name}</LocaleText></Link>
              {category.children.length > 0 && (
                <details className="sidebar-category-accordion" open={isActiveRoot}>
                  <summary aria-label="Alt kategorileri aç veya kapat"><ChevronDown size={14} /></summary>
                  <ul className="sidebar-subcategories">
                    {category.children.map((child) => (
                      <li key={child.id}>
                        <Link className={selectedCategory?.id === child.id ? 'is-current' : ''} href={getCategoryHref([category, child])}><LocaleText>{child.name}</LocaleText></Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </nav>

      <form action="/urunler" className="filter-form-fields">
        <input type="hidden" name="q" value={query} />
        <input type="hidden" name="kategori" value={selectedCategory?.slug ?? ''} />
        <input type="hidden" name="siralama" value={searchParams.siralama ?? 'onerilen'} />
        <details className="catalog-filter-section" open={Boolean(selectedBrand)}>
          <summary><LocaleText>Marka</LocaleText></summary>
          <select name="marka" defaultValue={selectedBrand} aria-label="Marka">
            <option value=""><LocaleText>Tüm Markalar</LocaleText></option>
            {brands.map((brand) => <option value={brand.slug} key={brand.id} data-no-translate>{formatBrandName(brand.name)}</option>)}
          </select>
        </details>
        <details className="catalog-filter-section" open={Boolean(searchParams.min || searchParams.max)}>
          <summary><LocaleText>Fiyat Aralığı (€)</LocaleText></summary>
          <div className="price-inputs">
            <label><span><LocaleText>Min</LocaleText></span><input name="min" type="number" min="0" step="0.01" placeholder="0" defaultValue={searchParams.min} aria-label="Minimum fiyat" /></label>
            <label><span><LocaleText>Maks</LocaleText></span><input name="max" type="number" min="0" step="0.01" placeholder="—" defaultValue={searchParams.max} aria-label="Maksimum fiyat" /></label>
          </div>
        </details>
        <details className="catalog-filter-section" open={searchParams.stok === '1'}>
          <summary><LocaleText>Stok durumu</LocaleText></summary>
          <label className="stock-filter"><input name="stok" type="checkbox" value="1" defaultChecked={searchParams.stok === '1'} /> <LocaleText>Stokta olanlar</LocaleText></label>
        </details>
        <div className="filter-actions">
          <button className="filter-submit" type="submit"><LocaleText>Filtreleri Uygula</LocaleText></button>
          <Link className="filter-reset" href={resetHref}><LocaleText>Sıfırla</LocaleText></Link>
        </div>
      </form>
    </div>
  );
}

export async function generateMetadata({ searchParams }: {searchParams: Promise<CatalogSearchParams>}) {
  const params = catalogParams(await searchParams);
  const filtered = Object.keys(params).some(key => key !== 'sayfa');
  const page = Number(params.sayfa ?? 1);
  return {
    title: params.q ? 'Arama Sonuçları' : page > 1 ? 'Ürünler · ' + page : 'Ürünler',
    ...(filtered ? { robots: { index: false, follow: true } } :
      { alternates: { canonical: page > 1 ? '/urunler?sayfa=' + page : '/urunler' } }),
  };
}

export default async function CatalogPage(props: { searchParams: Promise<CatalogSearchParams> }) {
  const searchParams = catalogParams(await props.searchParams);
  if (searchParams.kategori === 'proje-yonetimi') {
    const { redirect } = await import('next/navigation');
    redirect('/proje-yonetimi');
  }
  const query = searchParams.q?.trim().slice(0, 120) ?? '';
  const ranked = query ? await searchCatalog(query) : null;
  const ranks = new Map(ranked?.map((product, index) => [product.id, index]));
  const sortMode = searchParams.siralama === 'yeni' || searchParams.siralama === 'isim'
    ? searchParams.siralama
    : 'onerilen';
  const [activeCategoryRecords, selectedBrand, brands] = await Promise.all([
    getActiveCategoryRecords(),
    searchParams.marka ? prisma.brand.findUnique({ where: { slug: searchParams.marka } }) : Promise.resolve(null),
    prisma.brand.findMany({ where: { isActive: true, products: { some: { isActive: true } } }, orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } }),
  ]);
  const categoryRecords = activeCategoryRecords.filter((category) => category.showInNavigation);
  const categoryTree = buildCategoryTree(categoryRecords).filter((category) => category.children.length > 0);
  const electricToolRecord = categoryRecords.find((category) => category.slug === 'elektrikli-aletler');
  const electricToolCategory = electricToolRecord
    ? findCategoryPathById(categoryTree, electricToolRecord.id)?.at(-1)
    : null;
  const electricToolCategoryIds = new Set(electricToolCategory ? getCategoryAndDescendantIds(electricToolCategory) : []);
  const manualToolRecord = categoryRecords.find((category) => category.slug === 'el-aletleri');
  const manualToolCategory = manualToolRecord
    ? findCategoryPathById(categoryTree, manualToolRecord.id)?.at(-1)
    : null;
  const manualToolCategoryIds = new Set(manualToolCategory ? getCategoryAndDescendantIds(manualToolCategory) : []);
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
  const confirmedPrice = Number(confirmedRebarPrice.eur);
  const includesConfirmedPrice = (!searchParams.min || !Number.isFinite(minimumPrice) || minimumPrice <= confirmedPrice) &&
    (!searchParams.max || !Number.isFinite(maximumPrice) || maximumPrice >= confirmedPrice);
  const priceFilter = {
    ...(searchParams.min || searchParams.max ? { gt: 0 } : {}),
    ...(Number.isFinite(minimumPrice) && searchParams.min ? { gte: minimumPrice } : {}),
    ...(Number.isFinite(maximumPrice) && searchParams.max ? { lte: maximumPrice } : {}),
  };
  const where = {
    isActive: true, sku: { not: { startsWith: 'DEV-' } },
    ...(Object.keys(priceFilter).length || searchParams.stok === '1' ? { NOT: [{ sku: cableProductSku }] } : {}),
    ...(selectedCategory ? { categoryId: { in: getCategoryAndDescendantIds(selectedCategory) } } : {}),
    ...(selectedBrand ? { brandId: selectedBrand.id } : {}),
    ...(Object.keys(priceFilter).length ? { pricingMode: 'FIXED' as const, AND: [{ OR: [
      { variants: { none: { isActive: true } }, OR: [
        { eurSalePrice: priceFilter },
        { eurSalePrice: null, currencyCode: 'EUR' as const, salePrice: priceFilter },
        { eurSalePrice: null, currencyCode: 'EUR' as const, salePrice: null, regularPrice: priceFilter },
      ] },
      { variants: { some: { isActive: true, eurSalePrice: priceFilter } } },
      { currencyCode: 'EUR' as const, variants: { some: { isActive: true, eurSalePrice: null, salePrice: priceFilter } } },
      { currencyCode: 'EUR' as const, variants: { some: { isActive: true, eurSalePrice: null, salePrice: null, price: priceFilter } } },
      { currencyCode: 'EUR' as const, variants: { some: { isActive: true, eurSalePrice: null, salePrice: null, price: null } }, OR: [
        { eurSalePrice: priceFilter }, { eurSalePrice: null, salePrice: priceFilter },
        { eurSalePrice: null, salePrice: null, regularPrice: priceFilter },
      ] },
      ...(includesConfirmedPrice ? [{
        id: confirmedRebarPrice.productId,
        unit: confirmedRebarPrice.unit,
        eurSalePrice: confirmedRebarPrice.eur,
        variants: { some: { id: confirmedRebarPrice.variantId, isActive: true, eurSalePrice: null } },
        OR: [
          { currencyCode: { not: 'EUR' as const } },
          { variants: { some: { id: confirmedRebarPrice.variantId, isActive: true, eurSalePrice: null, salePrice: null, price: null } } },
        ],
      }] : []),
    ] }] } : {}),
    ...(searchParams.stok === '1' ? { stockQuantity: { gt: 0 }, unit: { equals: 'adet', mode: 'insensitive' as const } } : {}),
    ...(ranked ? { id: { in: ranked.map(product => product.id) } } : {}),
  };
  // Keep the existing ranking, but only hydrate relations for the current page.
  const loaded = await prisma.product.findMany({
    where, select: { id: true, sortOrder: true, createdAt: true, name: true }, orderBy: { id: 'asc' },
  });
  const products = orderUnorderedLast(loaded);
  const resultCount = products.length;
  if (ranked && sortMode === 'onerilen') products.sort((left, right) => (ranks.get(left.id) ?? Infinity) - (ranks.get(right.id) ?? Infinity));
  if (sortMode === 'yeni') products.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  if (sortMode === 'isim') products.sort((left, right) => left.name.localeCompare(right.name, 'tr', { sensitivity: 'base' }));
  const pageSize = 48;
  const pageCount = Math.max(1, Math.ceil(resultCount / pageSize));
  const requestedPage = Number(searchParams.sayfa);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(pageCount, requestedPage)) : 1;
  const ids = products.slice((page - 1) * pageSize, page * pageSize).map(item => item.id);
  const cards = ids.length ? await prisma.product.findMany({
    where: { ...where, id: { in: ids } }, select: productCardSelect,
  }) : [];
  const byId = new Map(cards.map(card => [card.id, card]));
  const visibleProducts = ids.flatMap(id => {
    const card = byId.get(id);
    return card ? [card] : [];
  });
  const pageHref = (number: number) => {
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries(searchParams)) if (key !== 'sayfa' && typeof value === 'string' && value) params.set(key,value);
    if (number > 1) params.set('sayfa', String(number));
    return params.size ? `/urunler?${params}` : '/urunler';
  };
  const title = selectedCategory?.name ?? (query ? 'Arama Sonuçları' : 'Ürünler');
  const filterProps = {
    categories: [...categoryTree].sort((a, b) => {
      const priority = (slug: string) => slug === 'proje-yonetimi' ? 0 : slug === 'is-guvenligi-ekipmanlari' ? 1 : 2;
      return priority(a.slug) - priority(b.slug);
    }),
    activeRoot,
    selectedCategory,
    selectedBrand: selectedBrand?.slug ?? '',
    brands,
    searchParams,
    query,
  };

  return (
    <div className="catalog-page">
      <CatalogArchitecturalBackground />
      <section className="catalog-intro">
        <div className="container-shell">
          <div className="breadcrumbs">
            <Link href="/"><LocaleText>Anasayfa</LocaleText></Link><span>/</span><Link href="/urunler"><LocaleText>Ürünler</LocaleText></Link>
            {selectedCategoryPath?.map((category, index) => (
              <span className="breadcrumb-part" key={category.id}><span>/</span><Link href={getCategoryHref(selectedCategoryPath.slice(0, index + 1))}><LocaleText>{category.name}</LocaleText></Link></span>
            ))}
            {!selectedCategory && query && <><span>/</span><strong><LocaleText>{title}</LocaleText></strong></>}
          </div>
          <h1><LocaleText>{title}</LocaleText></h1>
        </div>
      </section>

      <div className="container-shell catalog-layout">
        <section className="catalog-results" aria-label="Ürün sonuçları">
          <div className="catalog-toolbar">
            <div className="catalog-toolbar-count"><strong>{resultCount}</strong><span><LocaleText>ürün listeleniyor</LocaleText></span></div>
            <div className="catalog-toolbar-actions">
              <form action="/urunler" className="catalog-search">
              {selectedCategory && <input type="hidden" name="kategori" value={selectedCategory.slug} />}
              {selectedBrand && <input type="hidden" name="marka" value={selectedBrand.slug} />}
              {searchParams.min && <input type="hidden" name="min" value={searchParams.min} />}
              {searchParams.max && <input type="hidden" name="max" value={searchParams.max} />}
              {searchParams.stok === '1' && <input type="hidden" name="stok" value="1" />}
              <input name="q" type="search" defaultValue={query} placeholder="Ürün ara..." aria-label="Ürün ara" />
              <label className="catalog-sort">
                <span><LocaleText>Sırala</LocaleText></span>
                <select name="siralama" defaultValue={sortMode} aria-label="Sıralama">
                  <option value="onerilen"><LocaleText>Önerilen</LocaleText></option>
                  <option value="yeni"><LocaleText>En yeni</LocaleText></option>
                  <option value="isim"><LocaleText>İsim A–Z</LocaleText></option>
                </select>
              </label>
              <button type="submit" aria-label="Arama ve sıralama uygula"><Search size={16} /><span className="sr-only"><LocaleText>Uygula</LocaleText></span></button>
              </form>
              <details className="mobile-catalog-drawer">
                <summary><SlidersHorizontal size={15} /><LocaleText>Filtreler</LocaleText></summary>
                <CatalogFilters {...filterProps} />
              </details>
            </div>
          </div>

          <div className="product-grid catalog-product-grid">
            {visibleProducts.map((product, index) => <ProductCard priority={index < 2} key={product.id} product={product} electricToolCategoryIds={electricToolCategoryIds} manualToolCategoryIds={manualToolCategoryIds} />)}
            {visibleProducts.length === 0 && <div className="empty-state" role="status" style={{gridColumn:'1 / -1'}}>
              <p><LocaleText>Filtrelerinize uygun ürün bulunamadı.</LocaleText></p>
              <Link href="/urunler" className="button-outline"><LocaleText>Tüm Ürünler</LocaleText></Link>
            </div>}
          </div>
          {pageCount > 1 && <nav aria-label="Sayfalar" style={{display:'flex',justifyContent:'center',gap:16,alignItems:'center',padding:'24px 8px'}}>
            {page > 1 && <Link className="filter-reset" href={pageHref(page-1)}><LocaleText>Önceki sayfa</LocaleText></Link>}
            <span data-no-translate>{page} / {pageCount}</span>
            {page < pageCount && <Link className="filter-reset" href={pageHref(page+1)}><LocaleText>Sonraki sayfa</LocaleText></Link>}
          </nav>}
        </section>

        <aside className="catalog-sidebar" aria-label="Kategoriler ve filtreler">
          <CatalogFilters {...filterProps} />
        </aside>
      </div>
    </div>
  );
}
