import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { orderUnorderedLast } from '@/lib/product-order';
import OrderList from '@/components/admin/order-list';
import ProductOrderManager from '@/components/admin/product-order-manager';
import { moveProductsToCategory, saveProductOrder, saveSubcategoryOrder } from './actions';

export default async function OrderingPage(props: { searchParams: Promise<{ ana?: string; alt?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const mains = await prisma.category.findMany({ where: { parentId: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } });
  const main = mains.find((item) => item.id === searchParams.ana) ?? mains[0];
  const children = main ? await prisma.category.findMany({ where: { parentId: main.id }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, sortOrder: true, isActive: true, _count: { select: { products: true } } } }) : [];
  const child = children.find((item) => item.id === searchParams.alt) ?? children[0];
  const productRows = child ? await prisma.product.findMany({
    where: { categoryId: child.id },
    select: { id: true, name: true, sku: true, sortOrder: true, createdAt: true, isActive: true, images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } } },
  }) : [];
  const products = orderUnorderedLast(productRows);
  const activeCategories = await prisma.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, parentId: true } });
  const categoryOptions = activeCategories.filter((category) => !category.parentId).map((category) => ({ id: category.id, name: category.name, children: activeCategories.filter((item) => item.parentId === category.id).map((item) => ({ id: item.id, name: item.name })) }));

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading"><div><p className="eyebrow"><span />KATALOG</p><h1>Ürün Sıralaması</h1></div></header>
      <section className="admin-panel">
        <header className="admin-panel-heading"><div><h2>1. Ana Kategori</h2><p>Sıralanacak alt kategorilerin ana kategorisini seçin.</p></div></header>
        <div className="admin-order-tabs">
          {mains.map((item) => <Link key={item.id} href={`/admin/siralama?ana=${item.id}`} className={item.id === main?.id ? 'is-active' : ''}>{item.name}</Link>)}
        </div>
      </section>
      {main && (
        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2>2. Alt Kategori — {main.name}</h2><p>Ürünlerini sıralamak için bir alt kategori seçin.</p></div></header>
          <div className="admin-order-tabs">
            {children.map((item) => <Link key={item.id} href={`/admin/siralama?ana=${main.id}&alt=${item.id}`} className={item.id === child?.id ? 'is-active' : ''}>{item.name} ({item._count.products})</Link>)}
          </div>
          {children.length > 1 && (
            <details className="admin-order-subcategories">
              <summary>Alt kategorilerin menü sırasını düzenle</summary>
              <OrderList key={main.id + children.map((item) => item.id).sort().join()} parentId={main.id} saveLabel="Kaydet" onSave={saveSubcategoryOrder} items={children.map((item) => ({ id: item.id, name: item.name, meta: item.isActive ? undefined : 'Pasif' }))} />
            </details>
          )}
          {children.length === 0 && <p className="admin-empty-state">Bu kategorinin alt kategorisi yok.</p>}
        </section>
      )}
      {child && (
        <section className="admin-panel">
          <header className="admin-panel-heading"><div><h2>3. Ürün Sırası — {child.name}</h2><p>{products.length} ürün. Sürükleyin veya ↑ ↓ ile taşıyın, sonra kaydedin.</p></div></header>
          {products.length ? (
            <ProductOrderManager key={child.id} categoryId={child.id} mainId={main!.id} mainName={main!.name} subName={child.name} categoryOptions={categoryOptions} onSaveOrder={saveProductOrder} onMove={moveProductsToCategory} items={products.map((product) => ({ id: product.id, name: product.name, sku: product.sku, thumb: product.images[0]?.url ?? null, isActive: product.isActive }))} />
          ) : <p className="admin-empty-state">Bu kategoride ürün yok.</p>}
        </section>
      )}
    </div>
  );
}
