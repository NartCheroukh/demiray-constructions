import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { deleteProjectReview, updateProjectReview } from './actions';
import ConfirmDeleteForm from '@/components/admin/confirm-delete-form';
import { isProjectSchemaUnavailable } from '@/lib/project-submission';

const categories = [
  ['mimari-tasarim', 'Mimari Tasarım'],
  ['ic-mimari-tasarim', 'İç Mimari Tasarım'],
] as const;
const statuses = [['PENDING', 'Bekliyor'], ['APPROVED', 'Onaylandı'], ['REJECTED', 'Reddedildi']] as const;

export default async function ProjectReviewsAdmin(
  props: { searchParams?: Promise<{ category?: string; productId?: string; rating?: string; status?: string }> }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const category = categories.find(([slug]) => slug === searchParams?.category)?.[0];
  const status = statuses.find(([value]) => value === searchParams?.status)?.[0];
  const productId = searchParams?.productId || undefined;
  const rating = /^[1-5]$/.test(searchParams?.rating ?? '') ? Number(searchParams?.rating) : undefined;
  let reviews;
  let pendingCount;
  let products;
  try {
    [reviews, pendingCount, products] = await Promise.all([
      prisma.projectReview.findMany({ where: { ...(category ? { categorySlug: category } : {}), ...(productId ? { productId } : {}), ...(status ? { status } : {}), ...(rating ? { rating } : {}) }, include: { product: { select: { name: true, slug: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.projectReview.count({ where: { status: 'PENDING' } }),
      prisma.product.findMany({ where: { projectReviews: { some: {} } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
  } catch (error) {
    if (!isProjectSchemaUnavailable(error)) throw error;
    console.error('Project review administration is unavailable until its database migrations are applied.');
    return <div className="admin-dashboard"><header className="admin-page-heading"><div><p className="eyebrow"><span />PROJE YÖNETİMİ</p><h1>Yorumlar ve Değerlendirmeler</h1></div></header><p className="admin-empty-state">Yorum yönetimi, gerekli veritabanı güncellemeleri uygulanana kadar kullanılamıyor.</p></div>;
  }
  return <div className="admin-dashboard">
    <header className="admin-page-heading"><div><p className="eyebrow"><span />PROJE YÖNETİMİ</p><h1>Yorumlar ve Değerlendirmeler</h1></div><span>{pendingCount} bekleyen</span></header>
    <form className="project-admin-filters">
      <label>Kategori<select name="category" defaultValue={category ?? ''}><option value="">Tümü</option>{categories.map(([slug, name]) => <option value={slug} key={slug}>{name}</option>)}</select></label>
      <label>Ürün<select name="productId" defaultValue={productId ?? ''}><option value="">Tüm ürünler</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name}</option>)}</select></label>
      <label>Puan<select name="rating" defaultValue={rating ?? ''}><option value="">Tümü</option>{[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value} yıldız</option>)}</select></label>
      <label>Onay<select name="status" defaultValue={status ?? ''}><option value="">Tümü</option>{statuses.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>
      <button className="admin-action-button">Filtrele</button>
    </form>
    <section className="admin-quote-list">{reviews.map((review) => <article className="admin-panel admin-quote-panel" key={review.id}>
      <header className="admin-panel-heading"><div><h2>{review.rating} / 5 · {review.reviewerName || 'Misafir'}</h2><p>{review.product?.name ?? categories.find(([slug]) => slug === review.categorySlug)?.[1] ?? review.categorySlug} · {review.createdAt.toLocaleString('tr-TR')}</p></div><span>{statuses.find(([value]) => value === review.status)?.[1] ?? review.status}</span></header>
      <form action={updateProjectReview} className="admin-quote-form">
        <input type="hidden" name="id" value={review.id} />
        <label>Puan<select name="rating" defaultValue={review.rating}>{[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
        <label>Ad<input name="reviewerName" defaultValue={review.reviewerName ?? ''} maxLength={80} /></label>
        <label>Durum<select name="status" defaultValue={review.status}>{statuses.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>
        <label className="admin-quote-note">Yorum<textarea name="content" defaultValue={review.content} rows={3} maxLength={3000} required /></label>
        <button className="admin-action-button">Kaydet</button>
      </form>
      <ConfirmDeleteForm action={deleteProjectReview}><input type="hidden" name="id" value={review.id} /><button className="project-admin-delete">Yorumu sil</button></ConfirmDeleteForm>
    </article>)}{!reviews.length && <p className="admin-empty-state">Eşleşen değerlendirme yok.</p>}</section>
  </div>;
}
