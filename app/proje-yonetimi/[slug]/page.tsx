import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getProjectPages, projectPageSlugs } from '@/lib/project-pages';
import ProjectInquiryForm from '@/components/store/project-inquiry-form';
import ProjectReviews from '@/components/store/project-reviews';
import { getProjectUploadLimits } from '@/lib/project-submission';
import LocaleText from '@/components/store/locale-text';
import { costPlanVideoEmbedUrl } from '@/lib/project-page-video';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const titles: Record<string, string> = { 'mimari-tasarim': 'Mimari Tasarım', 'ic-mimari-tasarim': 'İç Mimari Tasarım', 'maliyet-yonetimi': 'Maliyet Yönetimi' };
  return Object.hasOwn(titles, slug) ? { title: titles[slug], alternates: { canonical: '/proje-yonetimi/' + slug } } : {};
}

export default async function ProjectPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  if (!projectPageSlugs.includes(params.slug as (typeof projectPageSlugs)[number])) notFound();
  const page = (await getProjectPages()).find((item) => item.slug === params.slug);
  if (!page) notFound();
  const uploadLimits = getProjectUploadLimits();
  const images = page.slug === 'maliyet-yonetimi' ? page.images.slice(0, 1) : page.images;
  const videoUrl = page.slug === 'maliyet-yonetimi' ? costPlanVideoEmbedUrl(page.videoEnabled, page.videoUrl) : null;

  return (
    <article className="project-page container-shell">
      <header className="project-page-heading">
        <h1 className="project-page-request-heading">
          {page.requestHeading.split('\n').map((line, index) => (
            <span className={index === page.requestHeadingGoldLine ? 'is-gold' : undefined} key={index}><LocaleText>{line}</LocaleText></span>
          ))}
        </h1>
      </header>
      <div className="project-page-content"><LocaleText>{page.intro}</LocaleText></div>
      <div className={page.slug === 'maliyet-yonetimi' ? `project-page-images is-cost-plan${videoUrl ? ' has-video' : ''}` : 'project-page-images'}>
        {images.filter(image => image.url).map((image, index) => (
          <figure className="project-page-image" key={index}>
            {image.url && <Image src={image.url} alt={`${page.title} - ${index + 1}`} fill unoptimized sizes="(max-width: 760px) 100vw, 50vw" />}
          </figure>
        ))}
        {videoUrl && (
          <iframe
            className="project-page-video"
            src={videoUrl}
            title="Maliyet yönetimi videosu"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="encrypted-media; picture-in-picture; web-share"
            allowFullScreen
          />
        )}
      </div>
      <section className="project-page-section">
        <h2><LocaleText>{page.drawingHeading}</LocaleText></h2>
        <div className="project-page-content"><LocaleText>{page.drawingContent}</LocaleText></div>
      </section>
      <div className="project-page-content project-page-additional"><LocaleText>{page.additionalContent1}</LocaleText></div>
      <div className="project-page-content project-page-additional"><LocaleText>{page.additionalContent2}</LocaleText></div>
      {page.slug !== 'maliyet-yonetimi' && <ProjectReviews categorySlug={page.slug} />}
      <section className="project-inquiry-section">
        <h2><LocaleText>İletişime Geçin</LocaleText></h2>
        <ProjectInquiryForm categorySlug={page.slug} limits={uploadLimits} />
      </section>
    </article>
  );
}
