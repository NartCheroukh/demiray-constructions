'use client';

import { sizeRule } from '@/lib/workwear';
import {shoeSku} from '@/lib/shoe-models';
import ShoePicker, { ShoeNumbers } from './shoe-picker';
import SizePicker from './size-picker';
import type { ContactDefaults } from '@/lib/customer-defaults';

import { isDescriptiveName } from '@/lib/translation-lookup';
import { useEffect, useState, useTransition } from 'react';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { type CurrencyCode } from '@/lib/utils';
import { addToCart } from '@/app/sepet/actions';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import { useProductVariant, type ProductVariantOption } from '@/components/store/product-variant-experience';
import QuoteRequestForm from '@/components/store/quote-request-form';
import { isStockUnitCompatible } from '@/lib/sale-unit';
import LocalizedPrice from '@/components/store/localized-price';

export default function ProductPurchase({
  price,
  estimate,
  estimateUnit,
  stock,
  sku,
  currencyCode,
  variants,
  variantType = 'Ürün Seçeneği',
  productId,
  isDevelopmentSample = false,
  unit = 'birim',
  stockUnit = null,
  productName,
  initialName,
  initialEmail, contact,
}: {
  price: number | null;
  estimate: number | null;
  estimateUnit: string | null;
  stock: number;
  sku: string;
  currencyCode: CurrencyCode;
  productId: string;
  variants: ProductVariantOption[];
  variantType?: string;
  isDevelopmentSample?: boolean;
  unit?: string;
  stockUnit?: string | null;
  productName: string;
  initialName?: string;
  initialEmail?: string;
  contact?: ContactDefaults;
}) {
  const { translate } = useSiteLocale();
  const { selectedVariant, selectVariant } = useProductVariant();
  const hasVariants = variants.length > 0;
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const displayedPrice = hasVariants ? selectedVariant?.price ?? null : price;
  const displayedEstimate = hasVariants ? selectedVariant?.estimate ?? null : estimate;
  const displayedEstimateUnit = hasVariants ? selectedVariant?.estimateUnit ?? null : estimateUnit;
  const isEstimateOnly = displayedPrice === null && displayedEstimate !== null;
  const displayedUnit = (isEstimateOnly ? displayedEstimateUnit ?? unit : unit).toLocaleLowerCase('tr-TR');
  const availableStock = hasVariants ? selectedVariant?.stock ?? 0 : stock;
  const canOrderUnit = isStockUnitCompatible(unit, stockUnit);
  const showCart = isEstimateOnly || (canOrderUnit && displayedPrice !== null && availableStock > 0);
  const maxQuantity = isEstimateOnly ? 1000 : Math.min(1000, Math.max(availableStock, 1));
  const variantName = (variant: ProductVariantOption) => (
    !isDescriptiveName(variant.name) && (variant.name === variant.sku || variant.name === sku) ? variant.name : translate(variant.name)
  );

  useEffect(() => { setQuantity(1); setMessage(''); }, [selectedVariant?.id]);

  if (isDevelopmentSample) {
    return <p className="development-product-notice">{translate('Geliştirme örneği. Resmi fiyat ve stok bilgisi henüz girilmedi.')}</p>;
  }

  if (sizeRule(sku)) {
    if (!price || !canOrderUnit) return <p>{translate('Fiyat ve stok talebiniz üzerine teyit edilir.')}</p>;
    return <SizePicker productId={productId} sku={sku} price={price} stock={stock}
      inventory={variants.map(v=>({name:v.name,stock:v.stock}))} />;
  }

  return (
    <>
      <div className="purchase-price">
        <span>{translate('Fiyat')} / <span className="purchase-price-unit" data-no-translate>{translate(displayedUnit)}</span></span>
        <div><strong>{displayedPrice !== null ? <LocalizedPrice value={displayedPrice} currency={currencyCode} /> : displayedEstimate !== null ? <LocalizedPrice value={displayedEstimate} currency={currencyCode} /> : translate('Fiyat İçin Teklif Al')}</strong></div>
      </div>
      {isEstimateOnly && <p className="price-estimate-notice" role="status">{translate('Fiyat ve stok talebiniz üzerine teyit edilir.')}</p>}
      {hasVariants && (
        <p className="selected-variant-sku">
          {translate('Seçili varyant:')} <strong data-no-translate>{selectedVariant ? variantName(selectedVariant) : '—'}</strong>
          {' · '}SKU: <strong data-no-translate>{selectedVariant?.sku ?? sku}</strong>
        </p>
      )}
      {(!hasVariants || selectedVariant) && <p className={availableStock > 0 ? 'detail-stock' : 'detail-stock is-empty'}>
        <span className="detail-stock-indicator" aria-hidden="true" /> {translate(availableStock > 0 ? 'Stokta' : 'Tükendi')}
      </p>}

      {hasVariants && sku===shoeSku && variantType==='Model / Koruma sınıfı / Numara' && selectedVariant ? (
        <ShoePicker variants={variants} selected={selectedVariant} select={selectVariant} pending={pending}/>
      ) : hasVariants && sku==='CG-170' && variantType==='Numara' && selectedVariant ? (
        <div className="shoe-picker">
          <ShoeNumbers variants={variants} selected={selectedVariant} select={selectVariant} pending={pending}/>
        </div>
      ) : hasVariants && (
        <fieldset className="variant-selector">
          <legend>{translate(variantType)}</legend>
          {variants.map((variant) => (
            <button
              className={selectedVariant?.id === variant.id ? 'variant-option is-selected' : 'variant-option'}
              key={variant.id}
              type="button"
              aria-pressed={selectedVariant?.id === variant.id}
              onClick={() => selectVariant(variant.id)}
            >
              <span className="variant-radio" />
              <span className="variant-thumbnail" aria-hidden="true" style={{ backgroundImage: variant.imageUrl ? `url(${JSON.stringify(variant.imageUrl)})` : undefined }} />
              <span className="variant-name"><span data-no-translate>{variantName(variant)}</span>{canOrderUnit && variant.stock < 1 ? ` ${translate('(Stokta yok)')}` : ''}</span>
              <span className="variant-price">
                <small data-no-translate>{variant.sku ?? sku}</small>
                <strong>{variant.price !== null ? <LocalizedPrice value={variant.price} currency={currencyCode} /> : variant.estimate !== null ? <LocalizedPrice value={variant.estimate} currency={currencyCode} /> : translate('Fiyat İçin Teklif Al')}</strong>
                {variant.price === null && variant.estimate !== null && <span className="price-estimate-label">{translate('Fiyat')} / <span data-no-translate>{translate((variant.estimateUnit ?? unit).toLocaleLowerCase('tr-TR'))}</span></span>}
              </span>
            </button>
          ))}
        </fieldset>
      )}

      {showCart && <div className="purchase-controls">
        <div className="quantity-control" aria-label={translate('Miktar')}>
          <button type="button" disabled={quantity <= 1 || pending} aria-label={translate('Miktarı azalt')} onClick={() => setQuantity((current) => Math.max(1, current - 1))}>
            <Minus size={12} />
          </button>
          <span aria-live="polite">{quantity}</span>
          <button type="button" disabled={quantity >= maxQuantity || pending} aria-label={translate('Miktarı artır')} onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}>
            <Plus size={12} />
          </button>
        </div>
        <button className="purchase-submit" type="button" disabled={pending || (hasVariants && !selectedVariant)} onClick={() => startTransition(async () => { const result = await addToCart(productId, quantity, selectedVariant?.id, isEstimateOnly); setMessage(result.error ?? 'Ürün sepete eklendi.');
      if (!result.error) window.dispatchEvent(new CustomEvent('demiray:cart-added', {
        detail: { text: translate('Ürün sepete eklendi.'), link: translate('Sepete Git') },
      })); })}>
          <ShoppingCart size={14} /> {pending ? translate('Ekleniyor...') : translate('Sepete Ekle')}
        </button>
      </div>}
      {message && <p className={message.startsWith('Ürün sepete') ? 'cart-add-message is-success' : 'cart-add-message'} role="status">{translate(message)} {message.startsWith('Ürün sepete') && <a href="/sepet">{translate('Sepete Git')}</a>}</p>}
      {!showCart && (!hasVariants || selectedVariant) && (
        <QuoteRequestForm key={selectedVariant?.id ?? productId} productId={productId} productName={productName} variantId={selectedVariant?.id} unit={unit} initialName={initialName} initialEmail={initialEmail} contact={contact} />
      )}
    </>
  );
}
