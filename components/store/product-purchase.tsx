'use client';

import { useState, useTransition } from 'react';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { formatPrice } from '@/lib/utils';
import { addToCart } from '@/app/sepet/actions';

type ProductVariantOption = {
  id: string;
  name: string;
  price: number | null;
  stock: number;
};

export default function ProductPurchase({
  price,
  stock,
  variants,
  productId,
  isDevelopmentSample = false,
  unit = 'birim',
}: {
  price: number;
  stock: number;
  productId: string;
  variants: ProductVariantOption[];
  isDevelopmentSample?: boolean;
  unit?: string;
}) {
  const availableVariants = variants.filter((variant) => variant.stock > 0);
  const [selectedVariantId, setSelectedVariantId] = useState(availableVariants[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const selectedVariant = availableVariants.find((variant) => variant.id === selectedVariantId);
  const displayedPrice = selectedVariant?.price ?? price;
  const availableStock = selectedVariant?.stock ?? stock;

  if (isDevelopmentSample) {
    return <p className="development-product-notice">Geliştirme örneği. Resmi fiyat ve stok bilgisi henüz girilmedi.</p>;
  }

  return (
    <>
      <div className="purchase-price">
        <span>Fiyat</span>
        <div><strong>{formatPrice(displayedPrice)}</strong><small>/ {unit}</small></div>
      </div>
      <p className={availableStock > 0 ? 'detail-stock' : 'detail-stock is-empty'}>
        <span /> {availableStock > 0 ? `Stokta Var — ${availableStock} adet` : 'Stokta Yok'}
      </p>

      {availableVariants.length > 0 && (
        <fieldset className="variant-selector">
          <legend>Ürün Seçeneği</legend>
          {availableVariants.map((variant) => (
            <button
              className={selectedVariantId === variant.id ? 'variant-option is-selected' : 'variant-option'}
              key={variant.id}
              type="button"
              aria-pressed={selectedVariantId === variant.id}
              onClick={() => setSelectedVariantId(variant.id)}
            >
              <span className="variant-radio" />
              <span className="variant-name">{variant.name}</span>
              <strong>{formatPrice(variant.price ?? price)}</strong>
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
        <button className="purchase-submit" type="button" disabled={availableStock < 1 || pending} onClick={() => startTransition(async () => { const result = await addToCart(productId, quantity, selectedVariant?.id); setMessage(result.error ?? 'Ürün sepete eklendi.'); })}>
          <ShoppingCart size={14} /> {pending ? 'Ekleniyor...' : selectedVariant?.name ?? 'Sepete Ekle'}
        </button>
      </div>
      {message && <p className={message.startsWith('Ürün sepete') ? 'cart-add-message is-success' : 'cart-add-message'} role="status">{message} {message.startsWith('Ürün sepete') && <a href="/sepet">Sepete Git</a>}</p>}
    </>
  );
}