'use client';

import { useRef, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { Product } from '@prisma/client';
import type { CategoryNode } from '@/lib/categories';
import { deleteProduct, saveProduct, suggestProductSku } from '@/app/admin/urunler/actions';
import ProductImageManager, { type InitialProductImage } from '@/components/admin/product-image-manager';
import ProductCategoryFields from '@/components/admin/product-category-fields';
import ProductAttributeEditor from '@/components/admin/product-attribute-editor';
import ProductVariantEditor, { type InitialVariant } from '@/components/admin/product-variant-editor';

type EditableProduct = Pick<Product,
  'id' | 'name' | 'slug' | 'sku' | 'barcode' | 'shortDescription' | 'description' |
  'regularPrice' | 'currencyCode' | 'customsShippingNote' | 'pricingMode' | 'salePrice' | 'costPrice' | 'vatRate' | 'stockQuantity' | 'unit' | 'stockUnit' |
  'lowStockThreshold' | 'brandId' | 'categoryId' | 'isActive' | 'isFeatured' |
  'isBestseller' | 'isNew' | 'sortOrder' | 'variantType' | 'seoTitle' | 'seoDescription'
> & { images?: InitialProductImage[]; variants?: InitialVariant[]; attributes?: Array<{ key: string; value: string }>; imageUrl?: string };

export default function ProductForm({
  product,
  brands,
  categories,
  submitLabel,
}: {
  product?: EditableProduct;
  brands: Array<{ id: string; name: string }>;
  categories: CategoryNode[];
  submitLabel: string;
}) {
  const isDevelopmentSample = product?.sku.startsWith('DEV-') ?? false;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [sku, setSku] = useState(product?.sku ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [skuSuggestionError, setSkuSuggestionError] = useState('');
  const categoryRequest = useRef(0);

  async function changeCategory(nextCategoryId: string) {
    setCategoryId(nextCategoryId);
    if (product || !nextCategoryId) return;
    const requestId = ++categoryRequest.current;
    const suggestion = await suggestProductSku(nextCategoryId);
    if (requestId !== categoryRequest.current) return;
    if (suggestion.ok) {
      setSku(suggestion.sku);
      setSkuSuggestionError('');
    } else {
      setSkuSuggestionError(suggestion.error);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setFeedback(null);
    startTransition(async () => {
      const result = await saveProduct(formData);
      setFeedback(result.ok ? { ok: true, text: product ? 'Değişiklikler kaydedildi.' : 'Ürün oluşturuldu.' } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });
  }

  function remove() {
    if (!product || !window.confirm('Bu ürünü kalıcı olarak silmek istediğinize emin misiniz?')) return;
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteProduct(product.id);
      if (!result.ok) setFeedback({ ok: false, text: result.error });
    });
  }

  return (
    <form onSubmit={submit} className="admin-product-form">
      {product && <input type="hidden" name="id" value={product.id} />}
      <div className="admin-product-wide"><span className="admin-form-section-label">GENEL</span></div>
      <label>Ürün Adı<input name="name" defaultValue={product?.name} required minLength={2} maxLength={180} /></label>
      <label>Slug<input name="slug" key={product?.slug} defaultValue={product?.slug} placeholder="Otomatik oluşturulur" maxLength={180} /></label>
      <label>SKU<input name="sku" value={sku} onChange={(event) => setSku(event.target.value)} minLength={2} maxLength={80} /></label>
      <label>Barkod<input name="barcode" defaultValue={product?.barcode ?? ''} maxLength={80} /></label>
      <ProductCategoryFields categories={categories} categoryId={categoryId} onCategoryChange={changeCategory} />
      {skuSuggestionError && <p className="admin-order-error admin-product-wide" role="alert">{skuSuggestionError}</p>}
      <label>Marka
        <select name="brandId" defaultValue={product?.brandId ?? ''}>
          <option value="">Markasız</option>
          {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
        </select>
      </label>
      <div className="admin-product-wide"><span className="admin-form-section-label">FİYATLANDIRMA</span></div>
      <label>Fiyatlandırma Modu
        <select name="pricingMode" defaultValue={product?.pricingMode ?? 'FIXED'}>
          <option value="FIXED">Sabit Fiyat</option>
          <option value="QUOTE_ONLY">Fiyat İçin Teklif Al</option>
        </select>
      </label>
      <label>Para Birimi
        <select name="currencyCode" defaultValue={product?.currencyCode ?? 'TRY'}>
          <option value="TRY">TRY — Türk Lirası</option>
          <option value="EUR">EUR — Euro</option>
          <option value="USD">USD — ABD Doları</option>
          <option value="GBP">GBP — İngiliz Sterlini</option>
        </select>
      </label>
      <label>Alış Fiyatı<input name="costPrice" type="number" min="0" step="0.01" defaultValue={product?.costPrice ?? ''} /></label>
      <label>Normal Fiyat{isDevelopmentSample ? ' (resmi fiyat)' : ''}<input name="regularPrice" type="number" min="0.01" step="0.01" defaultValue={isDevelopmentSample ? '' : product?.regularPrice} /></label>
      <label>İndirimli Fiyat<input name="salePrice" type="number" min="0.01" step="0.01" defaultValue={product?.salePrice ?? ''} /></label>
      <label>KDV %<input name="vatRate" type="number" min="0" max="100" step="0.01" defaultValue={product?.vatRate ?? 20} /></label>
      <div className="admin-product-wide"><span className="admin-form-section-label">STOK</span></div>
      <label>Stok{isDevelopmentSample ? ' (resmi stok)' : ''}<input name="stockQuantity" type="number" min="0" step="1" defaultValue={isDevelopmentSample ? '' : product?.stockQuantity ?? 0} /></label>
      <label>Kritik Stok Eşiği<input name="lowStockThreshold" type="number" min="0" step="1" defaultValue={product?.lowStockThreshold ?? 5} /></label>
      <label>Birim<input name="unit" defaultValue={product?.unit ?? 'adet'} required maxLength={24} /></label>
      {product && <label className="admin-product-wide"><input name="confirmStockUnit" type="checkbox" /> Ürün ve tüm varyant stoklarının girilen satış birimiyle doğrulandığını onaylıyorum{product.stockUnit ? ' (önceki stok birimi farklı veya doğrulanmamış)' : ''}</label>}
      <div className="admin-product-wide"><span className="admin-form-section-label">VARYANTLAR</span><ProductVariantEditor categoryId={categoryId} productId={product?.id} initialType={product?.variantType} initialVariants={product?.variants} /></div>
      <div className="admin-product-wide"><span className="admin-form-section-label">GÖRSELLER</span><ProductImageManager initialImages={product?.images?.map((image) => ({ ...image, mediaAssetId: null }))} /></div>
      <div className="admin-product-wide"><span className="admin-form-section-label">AÇIKLAMA</span></div>
      <label className="admin-product-wide">Kısa Açıklama<input name="shortDescription" defaultValue={product?.shortDescription ?? ''} maxLength={500} /></label>
      <label className="admin-product-wide">Ürün Açıklaması<textarea name="description" defaultValue={product?.description ?? ''} rows={3} maxLength={10000} /></label>
      <label className="admin-product-wide">Satış notu<input name="customsShippingNote" defaultValue={product?.customsShippingNote ?? ''} maxLength={240} placeholder="+ Gümrük + Nakliye" /></label>
      <div className="admin-product-wide"><span className="admin-form-section-label">TEKNİK ÖZELLİKLER</span><ProductAttributeEditor initialAttributes={product?.attributes} /></div>
      <div className="admin-product-wide"><span className="admin-form-section-label">SEO</span></div>
      <label className="admin-product-wide">SEO Başlığı<input name="seoTitle" defaultValue={product?.seoTitle ?? ''} maxLength={160} /></label>
      <label className="admin-product-wide">SEO Açıklaması<textarea name="seoDescription" defaultValue={product?.seoDescription ?? ''} rows={2} maxLength={320} /></label>
      <div className="admin-product-wide"><span className="admin-form-section-label">DURUM</span></div>
      <label>Sıra<input name="sortOrder" key={product?.sortOrder} type="number" min="0" step="1" defaultValue={product?.sortOrder ?? 0} /></label>
      <div className="admin-product-flags">
        <label><input name="isActive" type="checkbox" defaultChecked={product?.isActive ?? true} /> Aktif</label>
        <label><input name="isFeatured" type="checkbox" defaultChecked={product?.isFeatured ?? false} /> Vitrin</label>
        <label><input name="isBestseller" type="checkbox" defaultChecked={product?.isBestseller ?? false} /> Çok Satan</label>
        <label><input name="isNew" type="checkbox" defaultChecked={product?.isNew ?? false} /> Yeni</label>
      </div>
      <div className="admin-product-wide admin-product-form-actions">
        <button className="admin-action-button" type="submit" disabled={pending}>{pending ? 'Kaydediliyor...' : submitLabel}</button>
        {product && <button className="admin-delete-button" type="button" disabled={pending} onClick={remove}>Ürünü Sil</button>}
        {feedback && <span role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'admin-form-success' : 'admin-order-error'}>{feedback.text}</span>}
      </div>
    </form>
  );
}
