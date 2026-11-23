import { buildCategoryTree } from '@/lib/categories';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import BulkPriceManager from '@/components/admin/bulk-price-manager';
import Link from 'next/link';

export default async function BulkPricePage() {
  const admin = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const [categoryRows, brands, products] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, slug: true, parentId: true, sortOrder: true, showInNavigation: true } }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.product.findMany({ orderBy: { name: 'asc' }, take: 1000, select: { id: true, name: true, sku: true } }),
  ]);
  return <div className="admin-dashboard"><header className="admin-page-heading"><div><p className="eyebrow"><span />FİYAT YÖNETİMİ</p><h1>Toplu Fiyat Güncelleme</h1></div><Link className="admin-product-open" href="/admin/fiyatlar/gecmis">Fiyat Geçmişi</Link></header><section className="admin-panel bulk-price-panel"><header className="admin-panel-heading"><div><h2>Güncelleme Kapsamı</h2><p>Bu araç eski fiyat alanlarını değiştirir; doğrulanmış EUR fiyatları için Ürün ve Fiyat Yönetimi bölümünü kullanın. Önizleme ve onay olmadan değişiklik kaydedilmez.</p></div></header><BulkPriceManager categories={buildCategoryTree(categoryRows)} brands={brands} products={products} canEditCost={admin.role === 'SUPER_ADMIN'} /></section></div>;
}
