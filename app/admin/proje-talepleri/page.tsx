import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { deleteProjectInquiry, updateProjectInquiry } from './actions';
import ConfirmDeleteForm from '@/components/admin/confirm-delete-form';
import { isProjectSchemaUnavailable } from '@/lib/project-submission';

const categories = [
  ['mimari-tasarim', 'Mimari Tasarım'],
  ['ic-mimari-tasarim', 'İç Mimari Tasarım'],
] as const;
const statuses = [
  ['NEW', 'Yeni'],
  ['REVIEWING', 'İnceleniyor'],
  ['ANSWERED', 'Yanıtlandı'],
  ['COMPLETED', 'Tamamlandı'],
] as const;

export default async function ProjectInquiriesPage(props: { searchParams?: Promise<{ category?: string; status?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const category = categories.find(([slug]) => slug === searchParams?.category)?.[0];
  const status = statuses.find(([value]) => value === searchParams?.status)?.[0];
  let inquiries;
  try {
    inquiries = await prisma.projectInquiry.findMany({
      where: { ...(category ? { categorySlug: category } : {}), ...(status ? { status } : {}) },
      include: { attachments: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  } catch (error) {
    if (!isProjectSchemaUnavailable(error)) throw error;
    console.error('Project inquiry administration is unavailable until its database migrations are applied.');
    return <div className="admin-dashboard"><header className="admin-page-heading"><div><p className="eyebrow"><span />PROJE YÖNETİMİ</p><h1>Proje Talepleri</h1></div></header><p className="admin-empty-state">Proje talepleri, gerekli veritabanı güncellemeleri uygulanana kadar kullanılamıyor.</p></div>;
  }
  return <div className="admin-dashboard">
    <header className="admin-page-heading"><div><p className="eyebrow"><span />PROJE YÖNETİMİ</p><h1>Proje Talepleri</h1></div><span>{inquiries.length} kayıt · en fazla 200</span></header>
    <form className="project-admin-filters">
      <label>Kategori<select name="category" defaultValue={category ?? ''}><option value="">Tümü</option>{categories.map(([slug, name]) => <option value={slug} key={slug}>{name}</option>)}</select></label>
      <label>Durum<select name="status" defaultValue={status ?? ''}><option value="">Tümü</option>{statuses.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>
      <button className="admin-action-button">Filtrele</button>
    </form>
    <section className="admin-quote-list">
      {inquiries.map((inquiry) => <article className="admin-panel admin-quote-panel" key={inquiry.id}>
        <header className="admin-panel-heading">
          <div><h2>{inquiry.name} {inquiry.surname}{!inquiry.isRead && <span className="project-new-indicator"> · YENİ</span>}</h2><p>{inquiry.phone} · {inquiry.email}</p><small>{categories.find(([slug]) => slug === inquiry.categorySlug)?.[1] ?? inquiry.categorySlug}</small></div>
          <time dateTime={inquiry.createdAt.toISOString()}>{inquiry.createdAt.toLocaleString('tr-TR')}</time>
        </header>
        <details className="project-inquiry-details"><summary>Talep ayrıntıları · {inquiry.attachments.length} dosya</summary>
          {inquiry.attachments.map((file) => <a className="project-file-download" href={`/api/admin/project-inquiry-files/${file.id}`} key={file.id}>{file.fileName} · {(file.fileSize / 1024).toFixed(0)} KB · İndir</a>)}
          <form action={updateProjectInquiry} className="admin-quote-form">
            <input type="hidden" name="id" value={inquiry.id} />
            <label>Durum<select name="status" defaultValue={inquiry.status}>{statuses.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>
            <label>Okundu<select name="isRead" defaultValue={String(inquiry.isRead)}><option value="false">Okunmadı</option><option value="true">Okundu</option></select></label>
            <label className="admin-quote-note">İç not<textarea name="internalNotes" defaultValue={inquiry.internalNotes ?? ''} rows={3} maxLength={5000} /></label>
            <button className="admin-action-button">Kaydet</button>
          </form>
        </details>
        <ConfirmDeleteForm action={deleteProjectInquiry}><input type="hidden" name="id" value={inquiry.id} /><button className="project-admin-delete">Talebi sil</button></ConfirmDeleteForm>
      </article>)}
      {!inquiries.length && <p className="admin-empty-state">Eşleşen proje talebi bulunamadı.</p>}
    </section>
  </div>;
}
