import { Star } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import type { ProjectPageSlug } from '@/lib/project-pages';
import ProjectReviewForm from '@/components/store/project-review-form';
import { isProjectSchemaUnavailable, projectReviewScope } from '@/lib/project-submission';

export default async function ProjectReviews({ categorySlug, productId }: { categorySlug?: ProjectPageSlug; productId?: string }) {
  const where = { status: 'APPROVED', ...projectReviewScope({ categorySlug, productId }) };
  let reviews;
  let stats;
  try {
    [reviews, stats] = await Promise.all([
      prisma.projectReview.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.projectReview.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    ]);
  } catch (error) {
    console.error('Project reviews could not be loaded:', error);
    if (!isProjectSchemaUnavailable(error)) throw error;
    return <section className="project-reviews" aria-live="polite">
      <header className="project-review-heading">
        <div><h2>{productId ? 'Müşteri Yorumları' : 'Müşteri Değerlendirmeleri'}</h2></div>
      </header>
      <p className="customer-form-error" role="status">Değerlendirmeler şu anda yüklenemiyor. Yorum gönderimi geçici olarak devre dışı.</p>
    </section>;
  }
  const average = stats._avg.rating ?? 0;
  const count = stats._count._all;

  const productMode = Boolean(productId);
  return <section className="project-reviews">
    <header className="project-review-heading">
      <div><h2>{productMode ? 'Müşteri Yorumları' : 'Müşteri Değerlendirmeleri'}</h2><p>{count ? `${average.toFixed(1)} / 5 · ${count} değerlendirme` : 'Henüz onaylanmış değerlendirme yok.'}</p></div>
      {count > 0 && <span className="project-rating-average"><Star size={18} fill="currentColor" />{average.toFixed(1)}</span>}
    </header>
    <div className="project-review-list">{reviews.map((review) => (
      <article className="project-review-card" key={review.id}>
        <div className="project-review-card-stars" aria-label={`${review.rating} yıldız`}>{Array.from({ length: 5 }, (_, index) => <Star key={index} size={14} fill={index < review.rating ? 'currentColor' : 'none'} />)}</div>
        <p>{review.content}</p>
        <small>{review.reviewerName || 'Misafir'} · {review.createdAt.toLocaleDateString('tr-TR')}</small>
      </article>
    ))}</div>
    <ProjectReviewForm categorySlug={categorySlug} productId={productId} />
  </section>;
}
