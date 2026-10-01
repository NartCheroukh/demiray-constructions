'use client';

import Image from 'next/image';
import { useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2, X } from 'lucide-react';

type ManagedImage = { productImageId?: string; mediaAssetId?: string; url: string; width: number; height: number; altText: string; isPrimary: boolean };
export type InitialProductImage = { id: string; mediaAssetId: string | null; url: string; width: number | null; height: number | null; altText: string | null; isPrimary: boolean };

export default function ProductImageManager({ initialImages = [] }: { initialImages?: InitialProductImage[] }) {
  const [images, setImages] = useState<ManagedImage[]>(initialImages.map((image) => ({ productImageId: image.id, mediaAssetId: image.mediaAssetId ?? undefined, url: image.url, width: image.width ?? 900, height: image.height ?? 700, altText: image.altText ?? '', isPrimary: image.isPrimary })));
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<ManagedImage | null>(null);
  const imagesRef = useRef(images);
  const fileInput = useRef<HTMLInputElement>(null);
  const imagesInput = useRef<HTMLInputElement>(null);

  function update(next: ManagedImage[]) {
    const hasPrimary = next.some((entry) => entry.isPrimary);
    const normalized = next.map((image, index) => ({ ...image, isPrimary: hasPrimary ? image.isPrimary : index === 0 }));
    imagesRef.current = normalized;
    setImages(normalized);
    if (imagesInput.current) imagesInput.current.value = JSON.stringify(normalized.map(({ productImageId, mediaAssetId, altText, isPrimary }, sortOrder) => ({ productImageId, mediaAssetId, altText, isPrimary, sortOrder })));
  }

  async function uploadFiles(files: FileList | File[]) {
    const selected = Array.from(files);
    for (const file of selected) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setMessage('Bu dosya türü desteklenmiyor. JPG, PNG veya WEBP seçin.'); continue; }
      if (file.size > 8 * 1024 * 1024) { setMessage('Dosya boyutu çok büyük. En fazla 8 MB yükleyin.'); continue; }
      setMessage('Görsel yükleniyor...');
      setProgress(0);
      try {
        const asset = await new Promise<{ id: string; url: string; width: number; height: number }>((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open('POST', '/api/admin/media');
          request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100)); };
          request.onload = () => {
            const payload = JSON.parse(request.responseText) as { asset?: { id: string; url: string; width: number; height: number }; error?: string };
            if (request.status >= 200 && request.status < 300 && payload.asset) resolve(payload.asset);
            else reject(new Error(payload.error ?? 'Görsel yüklenemedi.'));
          };
          request.onerror = () => reject(new Error('Sunucuya ulaşılamadı.'));
          const data = new FormData();
          data.set('file', file);
          request.send(data);
        });
        update([...imagesRef.current, { mediaAssetId: asset.id, url: asset.url, width: asset.width, height: asset.height, altText: file.name.replace(/\.[^.]+$/, ''), isPrimary: imagesRef.current.length === 0 }]);
        setMessage('Görsel başarıyla yüklendi.');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Görsel yüklenemedi.');
      }
    }
    setProgress(0);
    if (fileInput.current) fileInput.current.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>) { event.preventDefault(); void uploadFiles(event.dataTransfer.files); }
  function onSelect(event: ChangeEvent<HTMLInputElement>) { if (event.target.files) void uploadFiles(event.target.files); }

  return <section className="admin-image-manager">
    <input ref={imagesInput} type="hidden" name="mediaImages" value={JSON.stringify(images.map(({ productImageId, mediaAssetId, altText, isPrimary }, sortOrder) => ({ productImageId, mediaAssetId, altText, isPrimary, sortOrder })))} />
    <input ref={fileInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onSelect} />
    <div className="admin-image-dropzone" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      <ImagePlus size={19} /><strong>Görselleri bırakın veya bilgisayardan seçin</strong><small>JPG, PNG, WEBP · en fazla 8 MB · çoklu seçim desteklenir</small>
      <button className="admin-action-button" type="button" onClick={() => fileInput.current?.click()}>Görsel Ekle</button>
      {message && <p role="status">{message}</p>}
      {progress > 0 && <progress max="100" value={progress} aria-label="Yükleme ilerlemesi" />}
    </div>
    <div className="admin-image-grid">{images.map((image, index) => <article className={image.isPrimary ? 'admin-image-item is-primary' : 'admin-image-item'} key={image.productImageId ?? image.mediaAssetId}>
      <button className="admin-image-preview" type="button" onClick={() => setPreview(image)} aria-label={`${image.altText || 'Görsel'} önizlemesini aç`}><Image src={image.url} alt={image.altText} fill unoptimized sizes="160px" /></button>
      <div className="admin-image-tools"><button type="button" title="Ana görsel yap" aria-label="Ana görsel yap" onClick={() => update(images.map((item, itemIndex) => ({ ...item, isPrimary: itemIndex === index })))}><Star size={13} fill={image.isPrimary ? 'currentColor' : 'none'} /></button><button type="button" title="Öne taşı" aria-label="Öne taşı" disabled={index === 0} onClick={() => { const next = [...images]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; update(next); }}><ArrowUp size={13} /></button><button type="button" title="Arkaya taşı" aria-label="Arkaya taşı" disabled={index === images.length - 1} onClick={() => { const next = [...images]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; update(next); }}><ArrowDown size={13} /></button><button type="button" title="Listeden kaldır" aria-label="Listeden kaldır" onClick={() => update(images.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={13} /></button></div>
      {image.isPrimary && <span className="admin-image-primary-label">ANA GÖRSEL</span>}
    </article>)}</div>
    {preview && <div className="admin-image-lightbox" role="presentation" onClick={() => setPreview(null)}><div role="dialog" aria-modal="true" aria-label="Görsel önizleme" onClick={(event) => event.stopPropagation()}><button type="button" aria-label="Önizlemeyi kapat" onClick={() => setPreview(null)}><X size={18} /></button><Image src={preview.url} alt={preview.altText} fill unoptimized sizes="80vw" /></div></div>}
  </section>;
}
