'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, type ChangeEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { z } from 'zod';
import { saveProjectPage } from '@/app/admin/proje-yonetimi/actions';
import type { ProjectPageData, ProjectPageSlug } from '@/lib/project-pages';
import { removedProjectImage } from '@/lib/project-page-images';
import { youtubeEmbedUrl } from '@/lib/project-page-video';

const labels: Record<ProjectPageSlug, string> = {
  'mimari-tasarim': 'Mimari Tasarım',
  'ic-mimari-tasarim': 'İç Mimari Tasarım',
  'maliyet-yonetimi': 'Maliyet Yönetimi',
};
const uploadResponseSchema = z.object({
  asset: z.object({ id: z.string().min(1), url: z.string().min(1) }).optional(),
  error: z.string().optional(),
});
type Draft = Omit<ProjectPageData, 'slug'>;
type Drafts = Record<ProjectPageSlug, Draft>;

function toDraft(page: ProjectPageData): Draft {
  return {
    title: page.title,
    intro: page.intro,
    requestHeading: page.requestHeading,
    requestHeadingGoldLine: page.requestHeadingGoldLine,
    drawingHeading: page.drawingHeading,
    drawingContent: page.drawingContent,
    additionalContent1: page.additionalContent1,
    additionalContent2: page.additionalContent2,
    videoUrl: page.videoUrl,
    videoEnabled: page.videoEnabled,
    images: page.images.map((image) => ({ ...image })),
  };
}

export default function ProjectPageEditor({ pages }: { pages: ProjectPageData[] }) {
  const [selected, setSelected] = useState<ProjectPageSlug>(pages[0].slug);
  const [saved, setSaved] = useState<Drafts>(() => Object.fromEntries(pages.map((page) => [page.slug, toDraft(page)]) as [ProjectPageSlug, Draft][] ) as Drafts);
  const [drafts, setDrafts] = useState<Drafts>(() => Object.fromEntries(pages.map((page) => [page.slug, toDraft(page)]) as [ProjectPageSlug, Draft][] ) as Drafts);
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const draft = drafts[selected];
  const isDirty = JSON.stringify(draft) !== JSON.stringify(saved[selected]);

  function updateDraft(update: (current: Draft) => Draft) {
    setDrafts((current) => ({ ...current, [selected]: update(current[selected]) }));
  }

  function selectCategory(slug: ProjectPageSlug) {
    if (slug === selected) return;
    if (isDirty) {
      setMessage('Önce değişiklikleri kaydedin veya iptal edin.');
      return;
    }
    setSelected(slug);
    setMessage('');
  }

  function cancelChanges() {
    setDrafts((current) => ({ ...current, [selected]: toDraft({ ...saved[selected], slug: selected }) }));
    setMessage('Kaydedilmemiş değişiklikler iptal edildi.');
  }

  async function uploadImage(index: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setMessage('En fazla 8 MB boyutunda JPG, PNG veya WEBP görseli seçin.');
      event.target.value = '';
      return;
    }

    setUploading(index);
    setMessage('Görsel yükleniyor...');
    try {
      const data = new FormData();
      data.set('file', file);
      data.set('altText', `${labels[selected]} ${index + 1}`);
      const response = await fetch('/api/admin/media', { method: 'POST', body: data });
      const parsed = uploadResponseSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error('Görsel yükleme yanıtı doğrulanamadı.');
      const result = parsed.data;
      if (!response.ok || !result.asset) throw new Error(result.error ?? 'Görsel yüklenemedi.');
      const asset = result.asset;
      updateDraft((current) => ({
        ...current,
        images: current.images.map((image, slot) => slot === index ? asset : image),
      }));
      setMessage('Görsel yüklendi. Kalıcılaştırmak için değişiklikleri kaydedin.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Görsel yüklenemedi.');
    } finally {
      setUploading(null);
      event.target.value = '';
    }
  }

  async function saveChanges() {
    setSaving(true);
    setMessage('');
    const formData = new FormData();
    formData.set('slug', selected);
    for (const field of ['title', 'intro', 'requestHeading', 'drawingHeading', 'drawingContent', 'additionalContent1', 'additionalContent2'] as const) {
      formData.set(field, draft[field]);
    }
    formData.set('requestHeadingGoldLine', String(draft.requestHeadingGoldLine));
    if (selected === 'maliyet-yonetimi') {
      formData.set('videoUrl', draft.videoUrl);
      formData.set('videoEnabled', String(draft.videoEnabled));
    }
    draft.images.forEach((image, index) => formData.set(`image${index + 1}`, image.id ?? ''));
    try {
      const result = await saveProjectPage(formData);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setSaved((current) => ({ ...current, [selected]: { ...draft, images: draft.images.map((image) => ({ ...image })) } }));
      setMessage(result.success ?? 'Değişiklikler kaydedildi.');
    } catch {
      setMessage('Değişiklikler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-panel project-page-editor">
      <div className="project-page-tabs" role="tablist" aria-label="Düzenlenecek proje kategorisi">
        {pages.map((page) => (
          <button
            type="button"
            role="tab"
            aria-selected={selected === page.slug}
            className={selected === page.slug ? 'project-page-tab is-active' : 'project-page-tab'}
            disabled={uploading !== null || saving}
            key={page.slug}
            onClick={() => selectCategory(page.slug)}
          >{labels[page.slug]}</button>
        ))}
      </div>
      <header className="admin-panel-heading">
        <div><h2>{labels[selected]} düzenleniyor</h2><p>Yaptığınız değişiklikler yalnızca bu kategoriye kaydedilir.</p></div>
        <Link className="section-link" href={`/proje-yonetimi/${selected}`} target="_blank">Sayfayı önizle</Link>
      </header>

      <div className="project-editor-group">
        <h3>Başlık ve giriş</h3>
        <label>Sayfa başlığı<input value={draft.title} maxLength={160} onChange={(event) => updateDraft((current) => ({ ...current, title: event.target.value }))} /></label>
        <label>Giriş metni<textarea rows={3} maxLength={20000} value={draft.intro} onChange={(event) => updateDraft((current) => ({ ...current, intro: event.target.value }))} /></label>
        <label>Sayfada görünen talep başlığı<textarea rows={2} maxLength={240} value={draft.requestHeading} onChange={(event) => {
          const requestHeading = event.target.value;
          updateDraft((current) => ({
            ...current,
            requestHeading,
            requestHeadingGoldLine: Math.min(current.requestHeadingGoldLine, requestHeading.split('\n').length - 1),
          }));
        }} /></label>
        <label>Altın renkte gösterilecek satır
          <select
            value={draft.requestHeadingGoldLine}
            onChange={(event) => updateDraft((current) => ({ ...current, requestHeadingGoldLine: Number(event.target.value) }))}
          >
            {draft.requestHeading.split('\n').map((line, index) => (
              <option key={index} value={index}>{line.trim() || `Satır ${index + 1}`}</option>
            ))}
          </select>
        </label>
      </div>

      {selected === 'maliyet-yonetimi' && (
        <div className="project-editor-group">
          <h3>Maliyet planı videosu</h3>
          <label>YouTube video bağlantısı
            <input type="url" maxLength={2048} value={draft.videoUrl} placeholder="https://www.youtube.com/watch?v=..." onChange={(event) => updateDraft((current) => ({ ...current, videoUrl: event.target.value }))} />
          </label>
          {draft.videoUrl && !youtubeEmbedUrl(draft.videoUrl.trim()) && <p role="alert">Geçerli bir YouTube video bağlantısı girin.</p>}
          <label className="project-video-toggle">
            <input type="checkbox" checked={draft.videoEnabled} onChange={(event) => updateDraft((current) => ({ ...current, videoEnabled: event.target.checked }))} />
            Videoyu sayfada göster
          </label>
          <p>Video varsayılan olarak kapalıdır. Bağlantıyı ekleyip etkinleştirdikten sonra değişiklikleri kaydedin.</p>
        </div>
      )}

      <div className="project-editor-group">
        <h3>Proje görselleri</h3>
        <div className={selected === 'maliyet-yonetimi' ? 'project-page-editor-images is-cost-plan' : 'project-page-editor-images'}>
          {(selected === 'maliyet-yonetimi' ? draft.images.slice(0, 1) : draft.images).map((image, index) => (
            <div className="project-page-editor-slot" key={index}>
              <span>Görsel {index + 1}</span>
              <div className="project-page-editor-preview">
                {image.url && <Image src={image.url} alt={`${labels[selected]} ${index + 1}`} fill unoptimized sizes="(max-width: 760px) 90vw, 360px" />}
              </div>
              <label className="admin-action-button project-image-upload">
                <ImagePlus size={14} /> {uploading === index ? 'Yükleniyor...' : image.url ? 'Görseli değiştir' : 'Görsel yükle'}
                <input className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading !== null || saving} onChange={(event) => void uploadImage(index, event)} />
              </label>
              {(image.id !== removedProjectImage && (image.id || image.url)) && <button className="project-page-remove-image" type="button" disabled={saving || uploading !== null} onClick={() => updateDraft((current) => ({ ...current, images: current.images.map((item, slot) => slot === index ? { id: selected === 'maliyet-yonetimi' ? removedProjectImage : null, url: null } : item) }))}>Görseli kaldır</button>}
            </div>
          ))}
        </div>
      </div>

      <div className="project-editor-group">
        <h3>Proje çizimi ve ek içerik</h3>
        <label>Proje çizim başlığı<input value={draft.drawingHeading} maxLength={160} onChange={(event) => updateDraft((current) => ({ ...current, drawingHeading: event.target.value }))} /></label>
        <label>Proje çizim metni<textarea rows={5} maxLength={20000} value={draft.drawingContent} onChange={(event) => updateDraft((current) => ({ ...current, drawingContent: event.target.value }))} /></label>
        <label>Ek içerik 1<textarea rows={5} maxLength={20000} value={draft.additionalContent1} onChange={(event) => updateDraft((current) => ({ ...current, additionalContent1: event.target.value }))} /></label>
        <label>Ek içerik 2<textarea rows={5} maxLength={20000} value={draft.additionalContent2} onChange={(event) => updateDraft((current) => ({ ...current, additionalContent2: event.target.value }))} /></label>
      </div>
      <div className="project-page-editor-actions">
        <button className="admin-action-button" type="button" disabled={!isDirty || saving || uploading !== null} onClick={() => void saveChanges()}>{saving ? 'Kaydediliyor...' : 'Değişiklikleri kaydet'}</button>
        <button className="project-page-cancel" type="button" disabled={!isDirty || saving || uploading !== null} onClick={cancelChanges}>İptal et</button>
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
