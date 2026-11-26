'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveCatalogDraft } from '@/app/admin/urun-fiyat-yonetimi/actions';

type Draft = { id: string; updatedAt: string; sku: string; name: string; price: string; categoryId: string; target: string; status: 'PENDING' | 'REJECTED' };
type Product = { id: string; name: string; sku: string; variants: Array<{ id: string; name: string; sku: string | null }> };

export default function CatalogDraftForm({ initial, products, categories, query }: { initial: Draft; products: Product[]; categories: Array<{ id: string; name: string }>; query: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    const warnLink = (event: MouseEvent) => {
      if (!dirty || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link && !window.confirm('Kaydedilmemiş taslak değişiklikleri kaybolacak. Devam edilsin mi?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', warnLink, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', warnLink, true); };
  }, [dirty]);
  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
  }
  function save(status: Draft['status']) {
    if (status === 'PENDING' && draft.target && !window.confirm('Seçtiğiniz katalog ürününü bu Excel satırı için açıkça onaylıyor musunuz?')) return;
    setFeedback(null);
    startTransition(async () => {
      const result = await saveCatalogDraft({ ...draft, updatedAt: initial.updatedAt, status, manualMatchApproved: status === 'PENDING' && Boolean(draft.target) });
      setFeedback(result);
      if (result.ok) {
        setDraft((current) => ({ ...current, status }));
        setDirty(false);
        router.refresh();
      }
    });
  }
  return <>
    <form className="admin-product-search" method="get" onSubmit={(event) => { if (dirty && !window.confirm('Kaydedilmemiş taslak değişiklikleri kaybolacak. Devam edilsin mi?')) event.preventDefault(); }}>
      <input name="q" defaultValue={query} aria-label="Katalog ürünü ara" placeholder="Eşleşecek ürün veya SKU ara" /><button type="submit">Ara</button>
    </form>
    <p>En fazla 50 ürün gösterilir. Elle seçilen eşleşme kaydedilirken ayrıca onaylanır.</p>
    <form className="admin-product-form" onSubmit={(event) => { event.preventDefault(); save('PENDING'); }}>
      <label>SKU<input maxLength={80} value={draft.sku} onChange={(event) => change('sku', event.target.value)} /></label>
      <label>Ürün adı<input maxLength={180} value={draft.name} onChange={(event) => change('name', event.target.value)} /></label>
      <label>EUR fiyatı<input inputMode="decimal" placeholder="Boş bırakılabilir" value={draft.price} onChange={(event) => change('price', event.target.value)} /></label>
      <label>Kategori<select value={draft.categoryId} onChange={(event) => change('categoryId', event.target.value)}><option value="">Seçilmedi</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="admin-product-wide">Katalog eşleşmesi<select value={draft.target} onChange={(event) => change('target', event.target.value)}><option value="">Eşleşme yok</option>{products.map((product) => <optgroup key={product.id} label={`${product.name} · ${product.sku}`}><option value={`p:${product.id}`}>Ürün · {product.name} · {product.sku}</option>{product.variants.map((variant) => <option key={variant.id} value={`v:${variant.id}`}>Varyant · {variant.name} · {variant.sku ?? 'SKU yok'}</option>)}</optgroup>)}</select></label>
      <div className="admin-product-wide admin-product-form-actions"><button type="submit" className="admin-action-button" disabled={pending}>Taslağı kaydet</button><button type="button" className="admin-status-button" disabled={pending} onClick={() => save('REJECTED')}>Kaydı reddet</button></div>
      {feedback && <p className={feedback.ok ? 'admin-form-success' : 'admin-form-error'} role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
    </form>
  </>;
}
