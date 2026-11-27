'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createCatalogDraftProduct, saveCatalogDraft } from '@/app/admin/urun-fiyat-yonetimi/actions';

type Draft = { id: string; updatedAt: string; sku: string; name: string; price: string; categoryId: string; target: string; status: 'PENDING' | 'REJECTED'; unit: string; variantName: string; productSku: string; productPrice: string };
type Product = { id: string; name: string; sku: string; variants: Array<{ id: string; name: string; sku: string | null }> };

export default function CatalogDraftForm({ initial, products, categories, query }: { initial: Draft; products: Product[]; categories: Array<{ id: string; name: string }>; query: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [manualPriceApproved, setManualPriceApproved] = useState(false);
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
      const result = await saveCatalogDraft({ ...draft, updatedAt: initial.updatedAt, status, manualMatchApproved: status === 'PENDING' && Boolean(draft.target), manualPriceApproved: status === 'PENDING' && manualPriceApproved });
      setFeedback(result);
      if (result.ok) {
        setDraft((current) => ({ ...current, status }));
        setDirty(false);
        router.refresh();
      }
    });
  }
  function createProduct() {
    if (draft.target || draft.status !== 'PENDING') return;
    const detail = draft.variantName.trim()
      ? 'Varyantlı pasif ürün oluşturulacak. Ürün SKU’su ve varsa ana ürün EUR fiyatı ayrıca girilmelidir.'
      : 'Pasif ürün oluşturulacak; SKU, kategori ve satış birimi kullanılacak.';
    if (!window.confirm(`${detail} Ürün müşteri kataloğunda yayımlanmayacak ve görsel üretilmeyecek. Devam edilsin mi?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const result = await createCatalogDraftProduct({
        rowId: draft.id, updatedAt: initial.updatedAt, categoryId: draft.categoryId,
        sku: draft.sku, productSku: draft.productSku, name: draft.name, unit: draft.unit,
        variantName: draft.variantName, productPrice: draft.productPrice, price: draft.price,
        manualPriceApproved,
      });
      setFeedback(result);
      if (result.ok) {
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
      <label>{draft.variantName.trim() ? 'Varyant SKU' : 'Ürün SKU'}<input maxLength={80} value={draft.sku} onChange={(event) => change('sku', event.target.value)} /></label>
      <label>{draft.variantName.trim() ? 'Ana ürün adı' : 'Ürün adı'}<input maxLength={180} value={draft.name} onChange={(event) => change('name', event.target.value)} /></label>
      <label>EUR fiyatı<input inputMode="decimal" placeholder="Boş bırakılabilir" value={draft.price} onChange={(event) => change('price', event.target.value)} /></label>
      <label className="admin-product-wide"><input type="checkbox" checked={manualPriceApproved} onChange={(event) => { setManualPriceApproved(event.target.checked); setDirty(true); }} /> EUR fiyatını ve satış birimini doğruladım; varsa Excel fiyat uyarısını inceledim. Yeni ürün oluşturursam bu değer pasif taslağa yazılır, ürün yayımlanmaz.</label>
      <label>Satış birimi<input maxLength={24} value={draft.unit} onChange={(event) => change('unit', event.target.value)} placeholder="Örn. adet, m, kg" /></label>
      <label>Varyant adı<input maxLength={80} value={draft.variantName} onChange={(event) => change('variantName', event.target.value)} placeholder="İsteğe bağlı" /></label>
      {draft.variantName.trim() && <>
        <label>Ana ürün SKU<input maxLength={80} value={draft.productSku} onChange={(event) => change('productSku', event.target.value)} placeholder="Varyant SKU’sundan farklı olmalı" /></label>
        <label>Ana ürün EUR fiyatı<input inputMode="decimal" maxLength={16} value={draft.productPrice} onChange={(event) => change('productPrice', event.target.value)} placeholder="İsteğe bağlı" /></label>
      </>}
      <label>Kategori<select value={draft.categoryId} onChange={(event) => change('categoryId', event.target.value)}><option value="">Seçilmedi</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="admin-product-wide">Katalog eşleşmesi<select value={draft.target} onChange={(event) => change('target', event.target.value)}><option value="">Eşleşme yok</option>{products.map((product) => <optgroup key={product.id} label={`${product.name} · ${product.sku}`}><option value={`p:${product.id}`}>Ürün · {product.name} · {product.sku}</option>{product.variants.map((variant) => <option key={variant.id} value={`v:${variant.id}`}>Varyant · {variant.name} · {variant.sku ?? 'SKU yok'}</option>)}</optgroup>)}</select></label>
      <div className="admin-product-wide admin-product-form-actions"><button type="submit" className="admin-action-button" disabled={pending}>Taslağı kaydet</button><button type="button" className="admin-status-button" disabled={pending} onClick={() => save('REJECTED')}>Kaydı reddet</button>{!draft.target && draft.status === 'PENDING' && <button type="button" className="admin-status-button" disabled={pending} onClick={createProduct}>Pasif ürün taslağı oluştur ve eşleştir</button>}</div>
      {feedback && <p className={feedback.ok ? 'admin-form-success' : 'admin-form-error'} role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
    </form>
  </>;
}
