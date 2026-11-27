import Link from 'next/link';
import CatalogImportWizard from '@/components/admin/catalog-import-wizard';
import CatalogRunHistory from '@/components/admin/catalog-run-history';
import CatalogWorkbookPreview from '@/components/admin/catalog-workbook-preview';
import { requireAdmin } from '@/lib/admin-access';
import { listImportRuns } from '@/lib/catalog-run';
import { prisma } from '@/lib/prisma';

export default async function ExcelManagementPage(props: { searchParams: Promise<{ dosya?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const [imports, selected, runs] = await Promise.all([
    prisma.catalogImport.findMany({ orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, fileName: true, createdAt: true, _count: { select: { rows: true } } } }),
    searchParams.dosya
      ? prisma.catalogImport.findUnique({ where: { id: searchParams.dosya }, select: { id: true, fileName: true, createdAt: true, _count: { select: { rows: true } } } })
      : Promise.resolve(null),
    listImportRuns(prisma),
  ]);
  const current = searchParams.dosya ? selected : imports[0];
  const choices = selected && !imports.some((item) => item.id === selected.id) ? [selected, ...imports] : imports;

  return <div className="admin-dashboard">
    <header className="admin-page-heading"><div><p className="eyebrow"><span />KATALOG YÖNETİMİ</p><h1>Excel Yönetim Sayfası</h1></div></header>
    <section className="admin-panel">
      <header className="admin-panel-heading"><div><h2>Excel yükle</h2><p>Dosya önce taslak olarak kaydedilir. Mevcut ürünlere yapılacak değişiklikler yönetici onayından sonra uygulanır; çakışmalar ve hatalar raporlanır.</p></div></header>
      <CatalogWorkbookPreview managementPath="/admin/excel-yonetimi" />
    </section>
    {imports.length > 0 && <section className="admin-panel">
      <form className="admin-product-form" action="/admin/excel-yonetimi">
        <label>Excel dosyası<select name="dosya" defaultValue={current?.id ?? ''}>
          {!current && <option value="">Dosya seçin</option>}
          {choices.map((item) => <option key={item.id} value={item.id}>{item.fileName} · {item._count.rows} satır · {item.createdAt.toLocaleDateString('tr-TR')}</option>)}
        </select></label>
        <button className="admin-action-button" type="submit">Dosyayı aç</button>
      </form>
      {!current && <p className="admin-form-error" role="alert">Seçilen Excel dosyası bulunamadı.</p>}
    </section>}
    {current && <>
      <CatalogImportWizard key={current.id} importId={current.id} fileName={current.fileName} />
      <p><Link className="admin-product-open" href={`/admin/urun-fiyat-yonetimi?sekme=eslestirme&dosya=${encodeURIComponent(current.id)}`}>Taslakları düzenle ve eşleşmeleri incele</Link></p>
    </>}
    <section className="admin-panel">
      <header className="admin-panel-heading"><div><h2>İşlem geçmişi</h2><p>Sonuç raporları ve geri alma önizlemesi</p></div></header>
      <CatalogRunHistory runs={runs} />
    </section>
  </div>;
}
