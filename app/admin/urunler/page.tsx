import Link from 'next/link';
import { getProductHref } from '@/lib/product-links';
import { Search } from 'lucide-react';
import { buildCategoryTree } from '@/lib/categories';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { formatPrice } from '@/lib/utils';
import ProductForm from '@/components/admin/product-form';
import { toggleProductActive } from './actions';
import ResilientImage from '@/components/store/resilient-image';

export default async function AdminProductsPage(props: { searchParams: Promise<{ q?: string; silindi?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const query = searchParams.q?.trim() ?? '';
  const [products, productCount, categories, brands] = await Promise.all([
    prisma.product.findMany({
      where: query ? { OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { sku: { contains: query, mode: 'insensitive' } },
        { variants: { some: { sku: { contains: query, mode: 'insensitive' } } } },
      ] } : {},
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { brand: true, category: { include: { parent: true } }, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] }, attributes: { orderBy: { key: 'asc' } }, variants: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    }),
    prisma.product.count(),
    prisma.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  const categoryTree = buildCategoryTree(categories);

  return (
    <div className="admin-dashboard admin-products-page">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />KATALOG YÖNETİMİ</p><h1>Ürünler</h1></div>
        <span>{productCount} kayıt · en fazla 50 listeleniyor</span>
      </header>
      {searchParams.silindi && <p className="admin-form-success" role="status">Ürün silindi.</p>}

      <section className="admin-panel admin-product-toolbar">
        <form action="/admin/urunler" className="admin-product-search">
          <Search size={14} />
          <input aria-label="Ürün veya SKU ara" name="q" defaultValue={query} placeholder="Ürün adı veya SKU ara..." />
          <button type="submit">Ara</button>
        </form>
        <details className="admin-product-create">
          <summary>Yeni Ürün</summary>
          <div className="admin-product-create-panel">
            <header className="admin-panel-heading"><div><h2>Ürün Oluştur</h2><p>Stok ve fiyat değişiklikleri envanter hareketi olarak kaydedilir.</p></div></header>
            <ProductForm brands={brands} categories={categoryTree} submitLabel="Ürünü Kaydet" />
          </div>
        </details>
      </section>

      <section className="admin-panel admin-product-list" aria-label="Ürün kayıtları">
        <div className="admin-product-table-head"><span>ÜRÜN</span><span>KATEGORİ / MARKA</span><span>FİYAT</span><span>STOK</span><span>DURUM</span><span>İŞLEM</span></div>
        {products.map((product) => {
          const { eurSalePrice, ...editable } = product;
          const editableProduct = { ...editable, variants: product.variants.map(({ id, name, sku, imageUrl, price, salePrice, stock, isActive }) => ({ id, name, sku, imageUrl, price, salePrice, stock, isActive })) };
          return (
          <article className="admin-product-record" key={product.id}>
            <div className="admin-product-row">
              <div className="admin-product-identity">
                {product.images[0] ? <ResilientImage src={product.images[0].url} alt="" width={46} height={46} /> : <span className="admin-product-image-empty" />}
                <span><strong>{product.name}</strong><small>{product.sku}</small></span>
              </div>
              <div className="admin-product-taxonomy"><span>{product.category?.parent?.name ?? product.category?.name ?? 'Kategorisiz'}</span><small>{product.category?.parent ? `${product.category.name} · ` : ''}{product.brand?.name ?? (product.sku.startsWith('DEV-') ? 'Geliştirme örneği' : 'Markasız')}</small></div>
              <strong className="admin-product-price">{product.sku.startsWith('DEV-') ? 'Örnek kayıt' : product.pricingMode === 'QUOTE_ONLY' ? 'Teklif ile' : eurSalePrice ? formatPrice(eurSalePrice.toNumber(), 'EUR') : formatPrice(product.salePrice ?? product.regularPrice, product.currencyCode)}</strong>
              <span className={product.sku.startsWith('DEV-') ? 'admin-product-stock' : product.pricingMode === 'QUOTE_ONLY' ? 'admin-product-stock' : product.stockQuantity <= product.lowStockThreshold ? 'admin-product-stock is-low' : 'admin-product-stock'}>{product.sku.startsWith('DEV-') ? 'Örnek' : product.pricingMode === 'QUOTE_ONLY' ? 'Teklifte belirlenir' : product.stockQuantity}</span>
              <span className={product.isActive ? 'admin-product-status is-active' : 'admin-product-status'}>{product.isActive ? 'Aktif' : 'Pasif'}</span>
              <div className="admin-product-actions">
                <details className="admin-product-edit">
                  <summary>Düzenle</summary>
                  <div className="admin-product-edit-panel">
                    <header className="admin-panel-heading"><div><h2>{product.name}</h2><p>Ürün bilgileri, fiyat, stok ve yayın durumu</p></div></header>
                    <p>Bu formdaki fiyatlar eski para birimindedir. Doğrulanmış EUR satış fiyatlarını Ürün ve Fiyat Yönetimi bölümünden düzenleyin.</p>
                    <ProductForm
                      product={editableProduct}
                      brands={brands}
                      categories={categoryTree}
                      submitLabel="Değişiklikleri Kaydet"
                    />
                  </div>
                </details>
                <form action={toggleProductActive}>
                  <input type="hidden" name="id" value={product.id} />
                  <button className="admin-status-button" type="submit">{product.isActive ? 'Devre Dışı' : 'Yeniden Etkinleştir'}</button>
                </form>
                <Link href={getProductHref(product.slug)} target="_blank" rel="noreferrer" className="admin-product-open">Gör</Link>
              </div>
            </div>
          </article>
        ); })}
        {products.length === 0 && <p className="admin-empty-state">Aramayla eşleşen ürün bulunamadı.</p>}
      </section>
    </div>
  );
}
