import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getProjectPages, projectPageSlugs } from '@/lib/project-pages';
import ProjectInquiryForm from '@/components/store/project-inquiry-form';
import ProjectReviews from '@/components/store/project-reviews';
import { getProjectUploadLimits } from '@/lib/project-submission';

export default async function ProjectPage({ params }: { params: { slug: string } }) {
  if (!projectPageSlugs.includes(params.slug as (typeof projectPageSlugs)[number])) notFound();
  const page = (await getProjectPages()).find((item) => item.slug === params.slug);
  if (!page) notFound();
  const uploadLimits = getProjectUploadLimits();

  return (
    <article className="project-page container-shell">
      <header className="project-page-heading">
        <h1 className="project-page-request-heading">
          {page.requestHeading.split('\n').map((line, index) => (
            <span className={index === page.requestHeadingGoldLine ? 'is-gold' : undefined} key={index}>{line}</span>
          ))}
        </h1>
      </header>
      <div className="project-page-content">{page.intro}</div>
      <div className="project-page-images">
        {page.images.map((image, index) => (
          <figure className="project-page-image" key={index}>
            {image.url
              ? <Image src={image.url} alt={`${page.title} - ${index + 1}`} fill unoptimized sizes="(max-width: 760px) 100vw, 50vw" />
              : <figcaption className="project-page-image-placeholder">Görsel {index + 1} henüz eklenmedi</figcaption>}
          </figure>
        ))}
      </div>
      <section className="project-page-section">
        <h2>{page.drawingHeading}</h2>
        <div className="project-page-content">{page.drawingContent}</div>
      </section>
      <div className="project-page-content project-page-additional">{page.additionalContent1}</div>
      <div className="project-page-content project-page-additional">{page.additionalContent2}</div>
      <ProjectReviews categorySlug={page.slug} />
      <section className="project-inquiry-section">
        <h2>İletişime Geçin</h2>
        <ProjectInquiryForm categorySlug={page.slug} limits={uploadLimits} />
      </section>
    </article>
  );
}
