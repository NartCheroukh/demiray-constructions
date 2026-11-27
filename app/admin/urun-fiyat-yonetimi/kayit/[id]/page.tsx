import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import CatalogDraftForm from '@/components/admin/catalog-draft-form';

export default async function CatalogDraftPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const row = await prisma.catalogImportRow.findUnique({ where: { id: params.id }, include: { import: { select: { fileName: true } }, matchProduct: { select: { id: true, name: true, sku: true, variants: { select: { id: true, name: true, sku: true } } } } } });
  if (!row) notFound();
  const query = (searchParams.q ?? '').trim().slice(0, 100);
  const sourceText = (index: number) => {
    if (!Array.isArray(row.source)) return '';
    const cell = row.source[index];
    if (!cell || typeof cell !== 'object' || Array.isArray(cell) || !('value' in cell) || typeof cell.value !== 'string') return '';
    return cell.value.startsWith('catalog-eur-validation-') ? '' : cell.value;
  };
  const suggestedIds = Array.isArray(row.suggestions) ? row.suggestions.flatMap((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item) && typeof item.productId === 'string') return [item.productId];
    return [];
  }) : [];
  const [products, suggestedProducts, categories] = await Promise.all([
    prisma.product.findMany({
      where: query ? { OR: [{ name: { contains: query, mode: 'insensitive' } }, { sku: { contains: query, mode: 'insensitive' } }, { variants: { some: { sku: { contains: query, mode: 'insensitive' } } } }] } : {},
      take: 50,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, sku: true, variants: { select: { id: true, name: true, sku: true } } },
    }),
    prisma.product.findMany({ where: { id: { in: suggestedIds } }, select: { id: true, name: true, sku: true, variants: { select: { id: true, name: true, sku: true } } } }),
    prisma.category.findMany({ where: { OR: [{ isActive: true }, ...(row.categoryId ? [{ id: row.categoryId }] : [])] }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  for (const product of suggestedProducts) if (!products.some((item) => item.id === product.id)) products.unshift(product);
  if (row.matchProduct && !products.some((product) => product.id === row.matchProduct?.id)) products.unshift(row.matchProduct);
  const initialTarget = row.matchVariantId ? `v:${row.matchVariantId}` : row.matchProductId ? `p:${row.matchProductId}` : '';
  return <div className="admin-dashboard">
    <header className="admin-page-heading"><div><p className="eyebrow"><span />EXCEL TASLAĞI</p><h1>{row.sku}</h1></div><Link className="admin-product-open" href="/admin/urun-fiyat-yonetimi?sekme=eslestirme">Kayıtlara dön</Link></header>
    <section className="admin-panel">
      <header className="admin-panel-heading"><div><h2>{row.import.fileName} · {row.rowNumber}. satır</h2><p>Yalnızca taslak değiştirilir; ürün ve satış fiyatı etkilenmez.</p></div></header>
      <p>Dosya kategorisi: {row.categoryLabel || '—'} · {row.generalName || '—'}</p>
      {Array.isArray(row.issues) && row.issues.length > 0 && <p>İlk analiz uyarıları: {row.issues.map(String).join('; ')}</p>}
      {suggestedProducts.length > 0 && <p>İsim önerileri: {suggestedProducts.map((product) => `${product.name} (${product.sku})`).join(', ')}</p>}
      <CatalogDraftForm
        initial={{
          id: row.id, updatedAt: row.updatedAt.toISOString(), sku: row.sku, name: row.name,
          price: row.eurPrice?.toFixed(2) ?? '', categoryId: row.categoryId ?? '', target: initialTarget,
          status: row.status === 'REJECTED' ? 'REJECTED' : 'PENDING', unit: sourceText(5), variantName: sourceText(16),
          productSku: '', productPrice: '',
        }}
        products={products}
        categories={categories}
        query={query}
      />
      <details><summary>Orijinal Excel sütunları</summary><pre className="catalog-source-json">{JSON.stringify(row.source, null, 2)}</pre></details>
    </section>
  </div>;
}
