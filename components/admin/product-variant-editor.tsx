'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { suggestProductSku } from '@/app/admin/urunler/actions';

export type InitialVariant = { id: string; name: string; sku: string | null; imageUrl: string | null; price: number | null; salePrice: number | null; stock: number; isActive: boolean };
type Row = { id?: string; name: string; sku: string; imageUrl: string; price: string; salePrice: string; stock: string; isActive: boolean };

const presetTypes = ['Kalınlık', 'Ölçü', 'Uzunluk', 'Renk', 'Model'];
const toRow = (variant: InitialVariant): Row => ({ id: variant.id, name: variant.name, sku: variant.sku ?? '', imageUrl: variant.imageUrl ?? '', price: variant.price?.toString() ?? '', salePrice: variant.salePrice?.toString() ?? '', stock: String(variant.stock), isActive: variant.isActive });
const toNumber = (value: string) => (value.trim() === '' ? null : Number(value.replace(',', '.')));

export default function ProductVariantEditor({ categoryId, productId, initialType, initialVariants = [] }: { categoryId?: string; productId?: string; initialType?: string | null; initialVariants?: InitialVariant[] }) {
  const [enabled, setEnabled] = useState(initialVariants.some((variant) => variant.isActive));
  const startsCustom = Boolean(initialType) && !presetTypes.includes(initialType!);
  const [typeChoice, setTypeChoice] = useState(startsCustom ? 'Diğer' : initialType || 'Kalınlık');
  const [customType, setCustomType] = useState(startsCustom ? initialType! : '');
  const [rows, setRows] = useState<Row[]>(initialVariants.map(toRow));
  const [skuSuggestionError, setSkuSuggestionError] = useState('');
  const [bulkStartSku, setBulkStartSku] = useState('');
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkUploadMessage, setBulkUploadMessage] = useState('');
  const [bulkFilesInput, setBulkFilesInput] = useState<HTMLInputElement | null>(null);

  const type = typeChoice === 'Diğer' ? customType.trim() : typeChoice;
  const payload = JSON.stringify({ enabled, type, items: rows.map((row) => ({ id: row.id, name: row.name, sku: row.sku, imageUrl: row.imageUrl || undefined, price: toNumber(row.price), salePrice: toNumber(row.salePrice), stock: Number(row.stock || 0), isActive: row.isActive })) });

  const update = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  const move = (from: number, to: number) => setRows((current) => {
    if (to < 0 || to >= current.length) return current;
    const next = [...current];
    next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  });

  async function addVariant() {
    let sku = '';
    if (categoryId) {
      const suggestion = await suggestProductSku(categoryId);
      if (suggestion.ok) {
        sku = suggestion.sku;
        setSkuSuggestionError('');
      } else {
        setSkuSuggestionError(suggestion.error);
      }
    } else {
      setSkuSuggestionError('Otomatik varyant kodu için önce ürüne kategori atayın.');
    }
    setRows((current) => [...current, { name: '', sku, imageUrl: '', price: '', salePrice: '', stock: '0', isActive: true }]);
  }

  async function addImageVariants(files: FileList | null) {
    if (!files?.length) return;
    setBulkUploading(true);
    setBulkUploadMessage('');
    setSkuSuggestionError('');
    try {
      const startMatch = bulkStartSku.trim().match(/^(.+-)(\d+)$/);
      if (bulkStartSku.trim() && !startMatch) throw new Error('İlk SKU için BW-031 biçiminde bir kod girin.');
      const knownNames = rows.map((row) => row.name.match(/^İsim\s+(\d+)$/i)?.[1]).filter(Boolean).map(Number);
      let nextName = Math.max(0, ...knownNames) + 1;
      const firstSequence = startMatch ? Number(startMatch[2]) : null;
      const skuPrefix = startMatch?.[1] ?? '';
      const sequenceWidth = startMatch?.[2].length ?? 3;
      const usedSkus = new Set(rows.map((row) => row.sku.trim().toLocaleUpperCase('en-US')).filter(Boolean));
      const selectedFiles = Array.from(files);

      for (const [index, file] of selectedFiles.entries()) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(`${file.name}: JPG, PNG veya WEBP dosyası seçin.`);
        if (file.size > 8 * 1024 * 1024) throw new Error(`${file.name}: dosya boyutu 8 MB sınırını aşıyor.`);

        const sku = firstSequence === null
          ? await suggestProductSku(categoryId ?? '').then((suggestion) => {
            if (!suggestion.ok) throw new Error(suggestion.error);
            return suggestion.sku;
          })
          : `${skuPrefix}${String(firstSequence + index).padStart(sequenceWidth, '0')}`;
        if (usedSkus.has(sku.toLocaleUpperCase('en-US'))) throw new Error(`${sku} bu ürünün başka bir varyantında kullanılıyor.`);
        usedSkus.add(sku.toLocaleUpperCase('en-US'));

        const data = new FormData();
        data.set('file', file);
        data.set('altText', `Duşakabin - İsim ${nextName}`);
        if (productId) data.set('productId', productId);
        const response = await fetch('/api/admin/media', { method: 'POST', body: data });
        const result = await response.json() as { asset?: { url: string }; error?: string };
        if (!response.ok || !result.asset) throw new Error(result.error ?? `${file.name}: görsel yüklenemedi.`);

        setRows((current) => [...current, {
          name: `İsim ${nextName++}`,
          sku,
          imageUrl: result.asset!.url,
          price: '',
          salePrice: '',
          stock: '0',
          isActive: true,
        }]);
      }
      if (rows.length === 0) setTypeChoice('Model');
      setEnabled(true);
      setBulkUploadMessage(`${selectedFiles.length} görsel varyant olarak eklendi. Kaydetmeyi unutmayın.`);
    } catch (error) {
      setSkuSuggestionError(error instanceof Error ? error.message : 'Görselli varyantlar eklenemedi.');
    } finally {
      setBulkUploading(false);
      if (bulkFilesInput) bulkFilesInput.value = '';
    }
  }

  return (
    <div className="admin-variant-editor">
      <input type="hidden" name="variants" value={payload} />
      <input ref={setBulkFilesInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => void addImageVariants(event.target.files)} />
      <label className="admin-variant-toggle"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Bu ürünün varyantları var</label>
      <div className="admin-variant-bulk">
        <label>İlk SKU kodu
          <input value={bulkStartSku} maxLength={80} placeholder="Otomatik veya BW-031" onChange={(event) => setBulkStartSku(event.target.value)} />
        </label>
        <button className="admin-status-button" type="button" disabled={bulkUploading} onClick={() => bulkFilesInput?.click()}><ImagePlus size={13} /> {bulkUploading ? 'GÖRSELLER EKLENİYOR...' : 'FOTOĞRAFLARDAN VARYANT EKLE'}</button>
        <small>Birden fazla fotoğraf seçin; her fotoğrafa sırayla İsim 1, İsim 2... ve otomatik SKU atanır.</small>
      </div>
      {bulkUploadMessage && <p className="admin-order-bulk" role="status">{bulkUploadMessage}</p>}
      {enabled && (
        <>
          <div className="admin-variant-type">
            <label>Varyant Türü
              <select value={typeChoice} onChange={(event) => setTypeChoice(event.target.value)}>
                {[...presetTypes, 'Diğer'].map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            {typeChoice === 'Diğer' && <label>Özel Tür Adı<input value={customType} maxLength={60} placeholder="Örn. Renk Tonu" onChange={(event) => setCustomType(event.target.value)} /></label>}
          </div>
          <div className="admin-variant-table" role="table">
            <div className="admin-variant-row admin-variant-head" role="row"><span>Değer</span><span>SKU</span><span>Normal Fiyat</span><span>İndirimli Fiyat</span><span>Stok</span><span>Aktif</span><span>Sıra</span><span>Sil</span></div>
            {rows.map((row, index) => (
              <div className="admin-variant-row" role="row" key={row.id ?? `new-${index}`}>
                <span className="admin-variant-name-cell"><input aria-label="Değer" value={row.name} maxLength={80} placeholder="18 mm" onChange={(event) => update(index, { name: event.target.value })} /><input aria-label="Varyant görseli URL" value={row.imageUrl} type="url" maxLength={2000} placeholder="Görsel URL (isteğe bağlı)" onChange={(event) => update(index, { imageUrl: event.target.value })} /></span>
                <input aria-label="SKU" value={row.sku} maxLength={80} onChange={(event) => update(index, { sku: event.target.value })} />
                <input aria-label="Normal Fiyat" type="number" min="0" step="0.01" value={row.price} placeholder="Ürün fiyatı" onChange={(event) => update(index, { price: event.target.value })} />
                <input aria-label="İndirimli Fiyat" type="number" min="0" step="0.01" value={row.salePrice} onChange={(event) => update(index, { salePrice: event.target.value })} />
                <input aria-label="Stok" type="number" min="0" step="1" value={row.stock} onChange={(event) => update(index, { stock: event.target.value })} />
                <input aria-label="Aktif" type="checkbox" checked={row.isActive} onChange={(event) => update(index, { isActive: event.target.checked })} />
                <span className="admin-order-buttons">
                  <span className="admin-order-number">{index + 1}</span>
                  <button type="button" aria-label="Varyantı yukarı taşı" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={13} /></button>
                  <button type="button" aria-label="Varyantı aşağı taşı" disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={13} /></button>
                </span>
                <button type="button" className="admin-variant-remove" aria-label="Varyantı sil" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
          <button className="admin-status-button" type="button" onClick={() => void addVariant()}><Plus size={13} /> VARYANT EKLE</button>
          {skuSuggestionError && <p className="admin-order-error" role="alert">{skuSuggestionError}</p>}
        </>
      )}
    </div>
  );
}
