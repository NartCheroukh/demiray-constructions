'use client';

import { useState, useTransition } from 'react';
import { applyBulkPriceChange, previewBulkPriceChange } from '@/app/admin/fiyatlar/actions';
import { formatPrice } from '@/lib/utils';
import type { CategoryNode } from '@/lib/categories';

type Config = { operation: 'PERCENT_INCREASE' | 'PERCENT_DECREASE' | 'FIXED_INCREASE' | 'FIXED_DECREASE'; value: number; field: 'regularPrice' | 'salePrice' | 'costPrice'; scope: 'all' | 'mainCategory' | 'subcategory' | 'brand' | 'selected'; categoryId: string; brandId: string; productIds: string[]; activeOnly: boolean; inStockOnly: boolean; rounding: 'NONE' | 'NEAREST_1' | 'NEAREST_5' | 'NEAREST_10' | 'ENDING_90' | 'ENDING_99'; reason: string };
type Preview = { id: string; name: string; sku: string; oldPrice: number; newPrice: number };

export default function BulkPriceManager({ categories, brands, products, canEditCost }: { categories: CategoryNode[]; brands: Array<{ id: string; name: string }>; products: Array<{ id: string; name: string; sku: string }>; canEditCost: boolean }) {
  const [config, setConfig] = useState<Config>({ operation: 'PERCENT_INCREASE', value: 0, field: 'regularPrice', scope: 'all', categoryId: '', brandId: '', productIds: [], activeOnly: true, inStockOnly: false, rounding: 'NONE', reason: '' });
  const [items, setItems] = useState<Preview[]>([]);
  const [previewToken, setPreviewToken] = useState('');
  const [message, setMessage] = useState('');
  const [batchId, setBatchId] = useState('');
  const [pending, startTransition] = useTransition();

  function change<K extends keyof Config>(key: K, value: Config[K]) { setConfig((current) => ({ ...current, [key]: value })); setItems([]); setPreviewToken(''); setMessage(''); }
  function preview() {
    setMessage(''); setBatchId('');
    startTransition(async () => {
      const result = await previewBulkPriceChange(config);
      if (!('items' in result)) { setItems([]); setPreviewToken(''); setMessage(result.error ?? 'Önizleme oluşturulamadı.'); }
      else { setItems(result.items); setPreviewToken(result.previewToken); }
    });
  }
  function apply() {
    const label = config.operation.startsWith('PERCENT') ? `%${config.value}` : `${formatPrice(config.value)}`;
    const direction = config.operation.endsWith('INCREASE') ? 'artırılacak' : 'düşürülecek';
    if (!window.confirm(`${items.length} ürünün fiyatı ${label} ${direction}. Bu işlem fiyatları toplu olarak değiştirecektir. Devam etmek istiyor musunuz?`)) return;
    startTransition(async () => {
      try {
        const result = await applyBulkPriceChange(config, items.map(({ id, oldPrice, newPrice }) => ({ id, oldPrice, newPrice })), previewToken);
        if (result.success) { setBatchId(result.batchId); setItems([]); setMessage(`${result.count} ürün güncellendi.`); }
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Fiyatlar güncellenemedi.'); }
    });
  }

  return <div className="bulk-price-manager"><form className="bulk-price-form" onSubmit={(event) => { event.preventDefault(); preview(); }}>
    <label>Ürün Kapsamı<select value={config.scope} onChange={(event) => change('scope', event.target.value as Config['scope'])}><option value="all">Tüm Ürünler</option><option value="mainCategory">Ana Kategori</option><option value="subcategory">Alt Kategori</option><option value="brand">Marka</option><option value="selected">Seçili Ürünler</option></select></label>
    {(config.scope === 'mainCategory' || config.scope === 'subcategory') && <label>{config.scope === 'mainCategory' ? 'Ana Kategori' : 'Alt Kategori'}<select value={config.categoryId} onChange={(event) => change('categoryId', event.target.value)} required><option value="">Seçin</option>{config.scope === 'mainCategory' ? categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>) : categories.flatMap((category) => category.children.map((child) => <option key={child.id} value={child.id}>{category.name} / {child.name}</option>))}</select></label>}
    {config.scope === 'brand' && <label>Marka<select value={config.brandId} onChange={(event) => change('brandId', event.target.value)} required><option value="">Seçin</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>}
    {config.scope === 'selected' && <label className="bulk-products-select">Ürünler<select multiple value={config.productIds} onChange={(event) => change('productIds', Array.from(event.target.selectedOptions, (option) => option.value))}>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></label>}
    <label>İşlem<select value={config.operation} onChange={(event) => change('operation', event.target.value as Config['operation'])}><option value="PERCENT_INCREASE">Yüzde Artır</option><option value="PERCENT_DECREASE">Yüzde Düşür</option><option value="FIXED_INCREASE">Tutar Ekle</option><option value="FIXED_DECREASE">Tutar Çıkar</option></select></label>
    <label>{config.operation.startsWith('PERCENT') ? 'Yüzde (%)' : 'Tutar (₺)'}<input type="number" min="0.01" max={config.operation === 'PERCENT_DECREASE' ? '99.99' : '100000000'} step="0.01" value={config.value || ''} onChange={(event) => change('value', Number(event.target.value))} required /></label>
    <label>Fiyat Alanı<select value={config.field} onChange={(event) => change('field', event.target.value as Config['field'])}><option value="regularPrice">Normal Satış Fiyatı</option><option value="salePrice">İndirimli Fiyat</option>{canEditCost && <option value="costPrice">Alış Fiyatı</option>}</select></label>
    <label>Yuvarlama<select value={config.rounding} onChange={(event) => change('rounding', event.target.value as Config['rounding'])}><option value="NONE">Özel yuvarlama yok</option><option value="NEAREST_1">En yakın 1 TL</option><option value="NEAREST_5">En yakın 5 TL</option><option value="NEAREST_10">En yakın 10 TL</option><option value="ENDING_90">.90 ile bitir</option><option value="ENDING_99">.99 ile bitir</option></select></label>
    <label className="bulk-price-note">Zam Nedeni / Açıklama<input maxLength={500} value={config.reason} onChange={(event) => change('reason', event.target.value)} placeholder="İsteğe bağlı" /></label>
    <label className="bulk-price-check"><input type="checkbox" checked={config.activeOnly} onChange={(event) => change('activeOnly', event.target.checked)} /> Yalnızca aktif ürünler</label>
    <label className="bulk-price-check"><input type="checkbox" checked={config.inStockOnly} onChange={(event) => change('inStockOnly', event.target.checked)} /> Yalnızca stokta olanlar</label>
    <button className="admin-action-button" type="submit" disabled={pending || config.value <= 0}>{pending ? 'Önizleme hazırlanıyor...' : 'Önizleme Oluştur'}</button>
  </form>
  {message && <p className={batchId ? 'admin-media-message is-success' : 'admin-form-error'} role="status">{message} {batchId && <a href={`/admin/fiyatlar/gecmis/${encodeURIComponent(batchId)}`}>{batchId}</a>}</p>}
  {items.length > 0 && <section className="bulk-price-preview"><header><div><p className="eyebrow"><span />ÖNİZLEME</p><h2>{items.length} ürün etkilenecek</h2></div><span>{config.operation.startsWith('PERCENT') ? `%${config.value}` : formatPrice(config.value)}</span></header><div className="bulk-price-table"><div className="bulk-price-table-head"><span>ÜRÜN</span><span>ESKİ FİYAT</span><span>YENİ FİYAT</span></div>{items.slice(0, 100).map((item) => <div className="bulk-price-row" key={item.id}><span><strong>{item.name}</strong><small>{item.sku}</small></span><span>{formatPrice(item.oldPrice)}</span><strong>{formatPrice(item.newPrice)}</strong></div>)}</div>{items.length > 100 && <p className="muted-copy">İlk 100 ürün gösteriliyor. Toplam {items.length} ürün uygulamaya dahil.</p>}<div className="bulk-price-actions"><button type="button" className="admin-status-button" onClick={() => { setItems([]); setPreviewToken(''); }}>İptal</button><button type="button" className="admin-action-button" disabled={pending || !previewToken} onClick={apply}>{pending ? 'Uygulanıyor...' : 'Değişiklikleri Uygula'}</button></div></section>}
  </div>;
}
