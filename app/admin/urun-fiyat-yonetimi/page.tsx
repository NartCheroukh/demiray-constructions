import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { formatPrice } from '@/lib/utils';
import CatalogWorkbookPreview from '@/components/admin/catalog-workbook-preview';
import CatalogSkuAssignments from '@/components/admin/catalog-sku-assignments';
import EurPriceManager, { type EurPriceRow } from '@/components/admin/eur-price-manager';
import CatalogImportWizard from '@/components/admin/catalog-import-wizard';
import CatalogRunHistory from '@/components/admin/catalog-run-history';
import { listImportRuns } from '@/lib/catalog-run';

const root = '/admin/urun-fiyat-yonetimi';
const tabs = [
  ['genel', 'Genel Bakış'],
  ['excel', 'Excel İçe Aktarma'],
  ['urunler', 'Ürün ve SKU Yönetimi'],
  ['fiyatlar', 'EUR Fiyat Yönetimi'],
  ['eslestirme', 'Eşleştirme ve Sorunlu Kayıtlar'],
  ['gecmis', 'İşlem Geçmişi'],
] as const;

export default async function CatalogManagementPage(
  props: { searchParams: Promise<{ sekme?: string; q?: string; sayfa?: string; durum?: string; dosya?: string }> }
) {
  const searchParams = await props.searchParams;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const tab = tabs.find(([key]) => key === searchParams.sekme)?.[0] ?? 'genel';
  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading"><div><p className="eyebrow"><span />KATALOG YÖNETİMİ</p><h1>Ürün ve Fiyat Yönetimi</h1></div></header>
      <nav className="admin-order-tabs catalog-tabs" aria-label="Katalog yönetimi bölümleri">
        {tabs.map(([key, title]) => <Link key={key} href={`${root}?sekme=${key}`} className={tab === key ? 'is-active' : undefined} aria-current={tab === key ? 'page' : undefined}>{title}</Link>)}
      </nav>
      {tab === 'genel' && <Overview />}
      {tab === 'excel' && <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Excel önizleme ve taslak kaydı</h2><p>Dosya satırları kaydedilir; katalog veya satış fiyatları değiştirilmez.</p></div></header><CatalogWorkbookPreview /></section>}
      {(tab === 'urunler' || tab === 'fiyatlar') && <Products query={searchParams.q ?? ''} pageInput={searchParams.sayfa} tab={tab} />}
      {tab === 'eslestirme' && <DraftRows query={searchParams.q ?? ''} pageInput={searchParams.sayfa} filter={searchParams.durum} importParam={searchParams.dosya} />}
      {tab === 'gecmis' && <><ImportHistory /><ImportHistoryDetails /></>}
    </div>
  );
}

async function Overview() {
  const [total, withSku, eur, tryCount, missingEur, pending, problematic, imports, priceBatches, activeWithoutEur] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { sku: { not: '' } } }),
    prisma.product.count({ where: { pricingMode: 'FIXED', OR: [{ eurSalePrice: { not: null } }, { currencyCode: 'EUR' }] } }),
    prisma.product.count({ where: { currencyCode: 'TRY' } }),
    prisma.product.count({ where: { OR: [{ pricingMode: 'QUOTE_ONLY' }, { eurSalePrice: null, currencyCode: { not: 'EUR' } }] } }),
    prisma.catalogImportRow.count({ where: { status: 'PENDING' } }),
    prisma.catalogImportRow.count({ where: { status: 'PENDING', NOT: { issues: { equals: [] } } } }),
    prisma.catalogImport.findMany({ take: 5, orderBy: { createdAt: 'desc' }, include: { _count: { select: { rows: true } } } }),
    prisma.priceUpdateBatch.findMany({ take: 5, orderBy: { createdAt: 'desc' } }),
    prisma.product.count({ where: { isActive: true, OR: [{ pricingMode: 'QUOTE_ONLY' }, { eurSalePrice: null, currencyCode: { not: 'EUR' } }] } }),
  ]);
  const metrics = [
    ['Toplam ürün', total], ['SKU atanmış', withSku], ['SKU bekleyen', total - withSku],
    ['EUR kayıtlı sabit fiyat', eur], ['TRY fiyatlı', tryCount], ['EUR satış fiyatı bekleyen', missingEur],
    ['Aktif ve EUR fiyatı olmayan (yayın öncesi)', activeWithoutEur],
    ['Bekleyen Excel satırı', pending], ['İlk analizde uyarı', problematic],
  ] as const;
  return <>
    <section className="admin-metrics" aria-label="Katalog özeti">{metrics.map(([label, value]) => <article className="admin-metric" key={label}><span>{label}</span><strong>{value}</strong></article>)}</section>
    <p><a className="admin-product-open" href="/api/admin/catalog-report?format=xlsx">Güncel kataloğu Excel olarak indir</a> · <a className="admin-product-open" href="/api/admin/catalog-report">CSV durum raporunu indir</a></p>
    <div className="admin-dashboard-grid">
      <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Son Excel dosyaları</h2><p>Yalnızca taslak kayıtları</p></div></header>
        {imports.length ? imports.map((item) => <p key={item.id}>{item.fileName} · {item._count.rows} satır · {item.createdAt.toLocaleString('tr-TR')}</p>) : <p className="admin-empty-state">Henüz dosya kaydedilmedi.</p>}
      </section>
      <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Son fiyat işlemleri</h2><p>Mevcut fiyat yönetimi geçmişi</p></div></header>
        {priceBatches.length ? priceBatches.map((item) => <p key={item.id}><Link href={`/admin/fiyatlar/gecmis/${encodeURIComponent(item.batchId)}`}>{item.batchId}</Link> · {item.productCount} ürün</p>) : <p className="admin-empty-state">Henüz fiyat işlemi yok.</p>}
      </section>
    </div>
  </>;
}

function pageNumber(input: string | undefined) {
  const value = Number(input ?? '1');
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

async function Products({ query, pageInput, tab }: { query: string; pageInput?: string; tab: 'urunler' | 'fiyatlar' }) {
  const q = query.trim().slice(0, 100);
  const where = q ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { sku: { contains: q, mode: 'insensitive' as const } }, { variants: { some: { sku: { contains: q, mode: 'insensitive' as const } } } }] } : {};
  const total = await prisma.product.count({ where });
  const pages = Math.max(1, Math.ceil(total / 25));
  const page = Math.min(pageNumber(pageInput), pages);
  const products = await prisma.product.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * 25, take: 25, select: { id: true, name: true, sku: true, currencyCode: true, pricingMode: true, regularPrice: true, salePrice: true, eurSalePrice: true, updatedAt: true, category: { select: { name: true } }, variants: { select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true } } } });
  const priceRows: EurPriceRow[] = products.flatMap((product) => {
    const make = (variant: typeof product.variants[number] | null): EurPriceRow => {
      const current = variant ? variant.eurSalePrice : product.eurSalePrice;
      const displayed = current;
      const legacy = variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice);
      return { key: variant?.id ?? product.id, productId: product.id, variantId: variant?.id ?? null, sku: variant?.sku ?? product.sku,
        name: `${product.name}${variant ? ` · ${variant.name}` : ''}${product.pricingMode === 'QUOTE_ONLY' ? ' · Teklif modunda' : ''}`,
        oldLabel: displayed ? formatPrice(displayed.toNumber(), 'EUR') : legacy === null ? 'Fiyat yok' : formatPrice(legacy, product.currencyCode),
        expectedPrice: current?.toFixed(2) ?? null, productUpdatedAt: product.updatedAt.toISOString(), price: '',
        ...(variant ? { variantPrice: variant.price, variantSalePrice: variant.salePrice } : {}) };
    };
    return [make(null), ...product.variants.filter((variant) => variant.sku).map(make)];
  });
  return <section className="admin-panel">
    <header className="admin-panel-heading"><div><h2>{tab === 'urunler' ? 'Ürün ve SKU kayıtları' : 'Kayıtlı fiyatlar'}</h2><p>{total} ürün · TRY tutarları EUR olarak yorumlanmaz.</p></div><Link className="admin-product-open" href={tab === 'urunler' ? '/admin/urunler' : '/admin/fiyatlar'}>{tab === 'urunler' ? 'Ürün düzenleme' : 'Mevcut toplu fiyat aracı'}</Link></header>
    <form className="admin-product-search" action={root}><input type="hidden" name="sekme" value={tab} /><input name="q" defaultValue={q} aria-label="Ürün veya SKU ara" placeholder="Ürün veya SKU ara" /><button type="submit">Ara</button></form>
    {tab === 'fiyatlar' ? <EurPriceManager rows={priceRows} source="MANUAL" /> : <div className="catalog-preview-table-wrap"><table className="catalog-preview-table"><thead><tr><th>Ürün</th><th>SKU</th><th>Kategori</th><th>Kayıtlı fiyat</th><th>Satış durumu</th></tr></thead><tbody>
      {products.map((product) => <tr key={product.id}><td>{product.name}</td><td>{product.sku}</td><td>{product.category?.name ?? '—'}</td><td>{product.eurSalePrice ? formatPrice(product.eurSalePrice.toNumber(), 'EUR') : formatPrice(product.salePrice ?? product.regularPrice, product.currencyCode)}</td><td>{(product.eurSalePrice || product.currencyCode === 'EUR') && product.pricingMode === 'FIXED' ? 'EUR kayıtlı' : 'EUR fiyatı bekliyor'}</td></tr>)}
    </tbody></table></div>}<Pagination tab={tab} page={page} pages={pages} query={q} />
  </section>;
}

async function DraftRows({ query, pageInput, filter, importParam }: { query: string; pageInput?: string; filter?: string; importParam?: string }) {
  const imports = await prisma.catalogImport.findMany({ orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, fileName: true, createdAt: true, _count: { select: { rows: true } } } });
  const selectedImport = imports.find((item) => item.id === importParam) ?? imports[0];
  if (!selectedImport) return <section className="admin-panel"><p className="admin-empty-state">Henüz Excel dosyası yüklenmedi.</p></section>;
  const q = query.trim().slice(0, 100);
  const selectedFilter = filter === 'uyari' || filter === 'bekleyen' || filter === 'reddedilen' ? filter : '';
  const where: Prisma.CatalogImportRowWhereInput = {
    importId: selectedImport.id,
    ...(q ? { OR: [{ sku: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {}),
    ...(selectedFilter === 'uyari' ? { NOT: { issues: { equals: [] } } } : {}),
    ...(selectedFilter === 'bekleyen' ? { status: 'PENDING' } : {}),
    ...(selectedFilter === 'reddedilen' ? { status: 'REJECTED' } : {}),
  };
  const total = await prisma.catalogImportRow.count({ where });
  const pages = Math.max(1, Math.ceil(total / 25));
  const page = Math.min(pageNumber(pageInput), pages);
  const rows = await prisma.catalogImportRow.findMany({ where, orderBy: [{ import: { createdAt: 'desc' } }, { rowNumber: 'asc' }], skip: (page - 1) * 25, take: 25, include: { import: { select: { fileName: true } }, matchProduct: { select: { id: true, name: true, sku: true, updatedAt: true, regularPrice: true, salePrice: true, currencyCode: true, eurSalePrice: true } }, matchVariant: { select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true } } } });
  const priceRows: EurPriceRow[] = rows.flatMap((row) => {
    const product = row.matchProduct;
    const variant = row.matchVariant;
    const sku = variant ? variant.sku : product?.sku;
    if (!product || !row.eurPrice || !sku || row.status !== 'PENDING' || !row.name.trim() || sku.trim().normalize('NFC').toLocaleUpperCase('tr-TR') !== row.normalizedSku) return [];
    const current = variant ? variant.eurSalePrice : product.eurSalePrice;
    const displayed = current;
    const legacy = variant ? (variant.salePrice ?? variant.price) : (product.salePrice ?? product.regularPrice);
    return [{ key: row.id, productId: product.id, variantId: variant?.id ?? null, sku, name: `${product.name}${variant ? ` · ${variant.name}` : ''}`,
      oldLabel: displayed ? formatPrice(displayed.toNumber(), 'EUR') : legacy === null ? 'Fiyat yok' : formatPrice(legacy, product.currencyCode), expectedPrice: current?.toFixed(2) ?? null,
      productUpdatedAt: product.updatedAt.toISOString(), price: row.eurPrice.toFixed(2), rowId: row.id, rowUpdatedAt: row.updatedAt.toISOString(),
      ...(variant ? { variantPrice: variant.price, variantSalePrice: variant.salePrice } : {}) }];
  });
  return <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Excel taslak kayıtları</h2><p>Eşleştirilmiş kayıtların SKU ataması seçilerek uygulanabilir.</p></div></header>
    <CatalogImportWizard importId={selectedImport.id} fileName={selectedImport.fileName} />
    <form className="admin-product-form" action={root}><input type="hidden" name="sekme" value="eslestirme" /><label>Excel dosyası<select name="dosya" defaultValue={selectedImport.id}>{imports.map((item) => <option key={item.id} value={item.id}>{item.fileName} · {item._count.rows} satır · {item.createdAt.toLocaleDateString('tr-TR')}</option>)}</select></label><label>SKU veya ürün ara<input name="q" defaultValue={q} placeholder="SKU veya ürün ara" /></label><label>Durum<select name="durum" defaultValue={selectedFilter}><option value="">Tümü</option><option value="uyari">İlk analizde uyarısı olanlar</option><option value="bekleyen">Bekleyenler</option><option value="reddedilen">Reddedilenler</option></select></label><button className="admin-action-button" type="submit">Filtrele</button></form>
    <CatalogSkuAssignments rows={rows.map((row) => ({ id: row.id, updatedAt: row.updatedAt.toISOString(), fileName: row.import.fileName, rowNumber: row.rowNumber, sku: row.sku, name: row.name, match: row.matchProduct ? `${row.matchProduct.name}${row.matchVariant ? ` · ${row.matchVariant.name}` : ''} · mevcut SKU: ${row.matchVariant ? row.matchVariant.sku ?? '—' : row.matchProduct.sku}` : '', price: row.eurPrice ? formatPrice(row.eurPrice.toNumber(), 'EUR') : null, status: row.status, selectable: row.status === 'PENDING' && Boolean(row.matchProductId && row.name.trim()) }))} />
    <h2>Excel EUR fiyatlarını uygula</h2><EurPriceManager rows={priceRows} source="EXCEL" />
    {!rows.length && <p className="admin-empty-state">Kayıt bulunamadı.</p>}<Pagination tab="eslestirme" page={page} pages={pages} query={q} filter={selectedFilter} importId={selectedImport.id} />
  </section>;
}

async function ImportHistory() {
  const runs = await listImportRuns(prisma);
  return <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Onaylanan aktarımlar</h2><p>Sonuç raporu ve onaylı geri alma</p></div></header><CatalogRunHistory runs={runs} /></section>;
}

async function ImportHistoryDetails() {
  const [batches, edits] = await Promise.all([
    prisma.catalogImport.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { actor: { select: { name: true, email: true } }, _count: { select: { rows: true } } } }),
    prisma.auditLog.findMany({ where: { action: { in: ['catalog_import_draft_updated', 'catalog_sku_assigned'] } }, orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { name: true, email: true } } } }),
  ]);
  return <section className="admin-panel"><header className="admin-panel-heading"><div><h2>Excel yükleme geçmişi</h2><p>İlk 50 yükleme</p></div><Link className="admin-product-open" href="/admin/fiyatlar/gecmis">Fiyat geçmişi</Link></header>
    {batches.length ? batches.map((batch) => <p key={batch.id}>{batch.createdAt.toLocaleString('tr-TR')} · {batch.fileName} · {batch._count.rows} satır · {batch.actor.name ?? batch.actor.email ?? 'Yönetici'}</p>) : <p className="admin-empty-state">Henüz dosya yüklenmedi.</p>}
    <h2>Taslak ve SKU işlemleri</h2>{edits.length ? edits.map((edit) => <details key={edit.id}><summary>{edit.createdAt.toLocaleString('tr-TR')} · {edit.user?.name ?? edit.user?.email ?? 'Yönetici'} · {edit.action === 'catalog_sku_assigned' ? 'SKU ataması' : 'Taslak düzenleme'}</summary><pre className="catalog-source-json">{edit.metadata}</pre></details>) : <p className="admin-empty-state">Henüz taslak veya SKU işlemi yapılmadı.</p>}
  </section>;
}

function Pagination({ tab, page, pages, query, filter, importId }: { tab: string; page: number; pages: number; query: string; filter?: string; importId?: string }) {
  const href = (next: number) => `${root}?${new URLSearchParams({ sekme: tab, sayfa: String(next), ...(query ? { q: query } : {}), ...(filter ? { durum: filter } : {}), ...(importId ? { dosya: importId } : {}) })}`;
  return <nav className="admin-order-tabs" aria-label="Sayfalama">{page > 1 && <Link href={href(page - 1)}>Önceki</Link>}<span>Sayfa {page} / {pages}</span>{page < pages && <Link href={href(page + 1)}>Sonraki</Link>}</nav>;
}
