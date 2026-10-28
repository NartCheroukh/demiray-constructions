'use client';

import Image from 'next/image';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Copy, ImagePlus, Search, Trash2, X } from 'lucide-react';

type Asset = { id: string; url: string; storageKey: string; altText: string | null; width: number; height: number; fileSize: number; createdAt: string; productId: string | null; projectPageUsed: boolean; product: { id: string; name: string } | null; productImages: Array<{ product: { id: string; name: string } }> };

export default function MediaLibrary({ initialAssets }: { initialAssets: Asset[] }) {
  const [assets, setAssets] = useState(initialAssets);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [pendingId, setPendingId] = useState('');
  const [preview, setPreview] = useState<Asset | null>(null);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const filtered = useMemo(() => assets.filter((asset) => `${asset.altText ?? ''} ${asset.storageKey} ${asset.product?.name ?? ''}`.toLowerCase().includes(query.toLowerCase())), [assets, query]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    for (const file of files) {
      const data = new FormData();
      data.set('file', file);
      data.set('altText', file.name.replace(/\.[^.]+$/, '').slice(0, 240));
      setMessage('Görsel yükleniyor...');
      setProgress(0);
      const result: { status: number; payload: { asset?: Asset; error?: string } } = await new Promise<{ status: number; payload: { asset?: Asset; error?: string } }>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('POST', '/api/admin/media');
        request.upload.onprogress = (progressEvent) => { if (progressEvent.lengthComputable) setProgress(Math.round(progressEvent.loaded / progressEvent.total * 100)); };
        request.onload = () => resolve({ status: request.status, payload: JSON.parse(request.responseText) });
        request.onerror = () => reject(new Error('Sunucuya ulaşılamadı.'));
        request.send(data);
      }).catch((error: unknown): { status: number; payload: { asset?: Asset; error?: string } } => ({ status: 500, payload: { error: error instanceof Error ? error.message : 'Görsel yüklenemedi.' } }));
      const { status, payload } = result;
      if (status < 200 || status >= 300 || !payload.asset) { setMessage(payload.error ?? 'Görsel yüklenemedi.'); continue; }
      setAssets((current) => [{ ...payload.asset!, altText: file.name, createdAt: new Date().toISOString(), productId: null, product: null, productImages: [] }, ...current]);
      setMessage('Görsel başarıyla yüklendi.');
    }
    setProgress(0);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function copy(url: string) {
    await navigator.clipboard.writeText(new URL(url, window.location.origin).toString());
    setMessage('Görsel bağlantısı kopyalandı.');
  }

  async function remove(asset: Asset) {
    if (asset.productId || asset.productImages.length || asset.projectPageUsed) { setMessage('Bu görsel kayıtlı bir içerikte kullanılıyor; önce içerikten kaldırın.'); return; }
    if (!window.confirm('Kullanılmayan görsel kalıcı olarak silinsin mi?')) return;
    setPendingId(asset.id);
    const response = await fetch('/api/admin/media', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: asset.id }) });
    const result = await response.json() as { error?: string };
    setPendingId('');
    if (!response.ok) { setMessage(result.error ?? 'Görsel silinemedi.'); return; }
    setAssets((current) => current.filter((item) => item.id !== asset.id));
    setMessage('Görsel silindi.');
  }

  return <div className="admin-media-library"><div className="admin-media-toolbar"><label className="admin-product-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Görsel veya ürün ara..." aria-label="Medya ara" /></label><input ref={inputRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={upload} /><button className="admin-action-button" type="button" onClick={() => inputRef.current?.click()}><ImagePlus size={14} /> Görsel Yükle</button></div>
    {message && <p className="admin-media-message" role="status">{message} {message === 'Görsel yükleniyor...' && `${progress}%`}</p>}{message === 'Görsel yükleniyor...' && <progress className="admin-media-progress" max="100" value={progress} aria-label="Yükleme ilerlemesi" />}
    <div className="admin-media-grid">{filtered.map((asset) => { const productName = asset.product?.name ?? asset.productImages[0]?.product.name; return <article className="admin-media-card" key={asset.id}><button className="admin-media-preview" type="button" onClick={() => setPreview(asset)}><Image src={asset.url} alt={asset.altText ?? ''} fill unoptimized sizes="(max-width: 760px) 45vw, 240px" /></button><div className="admin-media-info"><strong>{asset.altText || asset.storageKey}</strong><small>{asset.width} × {asset.height} · {(asset.fileSize / 1024).toFixed(0)} KB</small><small>{productName ? `Kullanımda: ${productName}` : asset.projectPageUsed ? 'Kullanımda: Proje Yönetimi' : 'Kullanılmıyor'}</small></div><div className="admin-media-actions"><button type="button" title="Bağlantıyı kopyala" aria-label="Bağlantıyı kopyala" onClick={() => void copy(asset.url)}><Copy size={14} /></button><button type="button" title="Görseli sil" aria-label="Görseli sil" disabled={Boolean(productName) || asset.projectPageUsed || pendingId === asset.id} onClick={() => void remove(asset)}><Trash2 size={14} /></button></div></article>; })}{!filtered.length && <p className="admin-empty-state">Eşleşen görsel bulunamadı.</p>}</div>
    {preview && <div className="admin-image-lightbox" role="presentation" onClick={() => setPreview(null)}><div role="dialog" aria-modal="true" aria-label="Medya önizleme" onClick={(event) => event.stopPropagation()}><button type="button" aria-label="Önizlemeyi kapat" onClick={() => setPreview(null)}><X size={18} /></button><Image src={preview.url} alt={preview.altText ?? ''} fill unoptimized sizes="80vw" /></div></div>}
  </div>;
}
