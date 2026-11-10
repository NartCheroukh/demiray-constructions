'use client';

import { useState, useTransition } from 'react';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { formatPrice, type CurrencyCode } from '@/lib/utils';
import { addToCart } from '@/app/sepet/actions';

type ProductVariantOption = {
  id: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  price: number | null;
  stock: number;
};

export default function ProductPurchase({
  price,
  stock,
  sku,
  currencyCode,
  variants,
  variantType = 'Ürün Seçeneği',
  productId,
  isDevelopmentSample = false,
  unit = 'birim',
}: {
  price: number;
  stock: number;
  sku: string;
  currencyCode: CurrencyCode;
  productId: string;
  variants: ProductVariantOption[];
  variantType?: string;
  isDevelopmentSample?: boolean;
  unit?: string;
}) {
  const hasVariants = variants.length > 0;
  const [selectedVariantId, setSelectedVariantId] = useState(variants[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId);
  const displayedPrice = selectedVariant?.price ?? price;
  const availableStock = hasVariants ? selectedVariant?.stock ?? 0 : stock;

  if (isDevelopmentSample) {
    return <p className="development-product-notice">Geliştirme örneği. Resmi fiyat ve stok bilgisi henüz girilmedi.</p>;
  }

  return (
    <>
      <div className="purchase-price">
        <span>Fiyat</span>
        <div><strong>{formatPrice(displayedPrice, currencyCode)}</strong><small>/ {unit}</small></div>
      </div>
      {hasVariants && <p className="selected-variant-sku">Seçili SKU: <strong data-no-translate>{selectedVariant?.sku ?? sku}</strong></p>}
      <p className={availableStock > 0 ? 'detail-stock' : 'detail-stock is-empty'}>
        <span /> {hasVariants && !selectedVariant ? 'Lütfen seçim yapın' : availableStock > 0 ? `Stokta Var — ${availableStock} adet` : 'Stokta Yok'}
      </p>

      {hasVariants && (
        <fieldset className="variant-selector">
          <legend>{variantType}</legend>
          {variants.map((variant) => (
            <button
              className={selectedVariantId === variant.id ? 'variant-option is-selected' : 'variant-option'}
              key={variant.id}
              type="button"
              aria-pressed={selectedVariantId === variant.id}
              onClick={() => { setSelectedVariantId(variant.id); setQuantity(1); }}
            >
              <span className="variant-radio" />
              <span className="variant-thumbnail" aria-hidden="true" style={{ backgroundImage: variant.imageUrl ? `url(${JSON.stringify(variant.imageUrl)})` : undefined }} />
              <span className="variant-name">{variant.name}{variant.stock < 1 ? ' (Stokta yok)' : ''}</span>
              <span className="variant-price"><small data-no-translate>{variant.sku ?? sku}</small><strong>{formatPrice(variant.price ?? price, currencyCode)}</strong></span>
            </button>
          ))}
        </fieldset>
      )}

      <div className="purchase-controls">
        <div className="quantity-control" aria-label="Miktar">
          <button type="button" aria-label="Miktarı azalt" onClick={() => setQuantity((current) => Math.max(1, current - 1))}>
            <Minus size={12} />
          </button>
          <span aria-live="polite">{quantity}</span>
          <button type="button" aria-label="Miktarı artır" onClick={() => setQuantity((current) => Math.min(Math.max(availableStock, 1), current + 1))}>
            <Plus size={12} />
          </button>
        </div>
        <button className="purchase-submit" type="button" disabled={availableStock < 1 || pending || (hasVariants && !selectedVariant)} onClick={() => startTransition(async () => { const result = await addToCart(productId, quantity, selectedVariant?.id); setMessage(result.error ?? 'Ürün sepete eklendi.'); })}>
          <ShoppingCart size={14} /> {pending ? 'Ekleniyor...' : 'Sepete Ekle'}
        </button>
      </div>
      {message && <p className={message.startsWith('Ürün sepete') ? 'cart-add-message is-success' : 'cart-add-message'} role="status">{message} {message.startsWith('Ürün sepete') && <a href="/sepet">Sepete Git</a>}</p>}
    </>
  );
}