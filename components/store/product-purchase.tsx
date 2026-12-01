'use client';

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
  initialEmail,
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
  const displayedUnit = isEstimateOnly ? displayedEstimateUnit ?? unit : unit;
  const availableStock = hasVariants ? selectedVariant?.stock ?? 0 : stock;
  const canOrderUnit = isStockUnitCompatible(unit, stockUnit);
  const variantName = (variant: ProductVariantOption) => (
    variant.name === variant.sku || variant.name === sku ? variant.name : translate(variant.name)
  );

  useEffect(() => setQuantity(1), [selectedVariant?.id]);

  if (isDevelopmentSample) {
    return <p className="development-product-notice">{translate('Geliştirme örneği. Resmi fiyat ve stok bilgisi henüz girilmedi.')}</p>;
  }

  return (
    <>
      <div className="purchase-price">
        <span>{translate(isEstimateOnly ? 'Tahmini fiyat' : 'Fiyat')}</span>
        <div><strong>{displayedPrice !== null ? <LocalizedPrice value={displayedPrice} currency={currencyCode} /> : displayedEstimate !== null ? <LocalizedPrice value={displayedEstimate} currency={currencyCode} /> : translate('Fiyat İçin Teklif Al')}</strong> {displayedPrice !== null || displayedEstimate !== null ? <small>/ {translate(displayedUnit)}</small> : null}</div>
      </div>
      {isEstimateOnly && <p className="price-estimate-notice" role="status">{translate('Bu tahmini fiyat bilgilendirme amaçlıdır; doğrulanmış satış fiyatı değildir. Satın alma kapalıdır.')}</p>}
      {hasVariants && (
        <p className="selected-variant-sku">
          {translate('Seçili varyant:')} <strong data-no-translate>{selectedVariant ? variantName(selectedVariant) : '—'}</strong>
          {' · '}SKU: <strong data-no-translate>{selectedVariant?.sku ?? sku}</strong>
        </p>
      )}
      {!isEstimateOnly && <p className={canOrderUnit && availableStock > 0 ? 'detail-stock' : 'detail-stock is-empty'}>
        <span className="detail-stock-indicator" aria-hidden="true" /> {!canOrderUnit ? translate('Stok birimi doğrulanıyor') : hasVariants && !selectedVariant ? translate('Lütfen seçim yapın') : availableStock > 0 ? <>{translate('Stokta Var')} — <span data-no-translate className="detail-stock-quantity">{availableStock}</span> {translate(unit)}</> : translate('Stokta Yok')}
      </p>}

      {hasVariants && (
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
                {variant.price === null && variant.estimate !== null && <span className="price-estimate-label">{translate('Tahmini fiyat')}{variant.estimateUnit && variant.estimateUnit !== 'adet' ? ` / ${translate(variant.estimateUnit)}` : ''}</span>}
              </span>
            </button>
          ))}
        </fieldset>
      )}

      <div className={isEstimateOnly ? 'purchase-controls is-estimate-only' : 'purchase-controls'}>
        {canOrderUnit && !isEstimateOnly && <div className="quantity-control" aria-label={translate('Miktar')}>
          <button type="button" aria-label={translate('Miktarı azalt')} onClick={() => setQuantity((current) => Math.max(1, current - 1))}>
            <Minus size={12} />
          </button>
          <span aria-live="polite">{quantity}</span>
          <button type="button" aria-label={translate('Miktarı artır')} onClick={() => setQuantity((current) => Math.min(Math.max(availableStock, 1), current + 1))}>
            <Plus size={12} />
          </button>
        </div>}
        <button className="purchase-submit" type="button" disabled={!canOrderUnit || displayedPrice === null || availableStock < 1 || pending || (hasVariants && !selectedVariant)} onClick={() => startTransition(async () => { const result = await addToCart(productId, quantity, selectedVariant?.id); setMessage(result.error ?? 'Ürün sepete eklendi.'); })}>
          <ShoppingCart size={14} /> {isEstimateOnly ? translate('Satın alma kapalı') : pending ? translate('Ekleniyor...') : translate('Sepete Ekle')}
        </button>
      </div>
      {!canOrderUnit && <p role="status">{translate('Satış veya stok birimi henüz doğrulanmadı.')}</p>}
      {message && <p className={message.startsWith('Ürün sepete') ? 'cart-add-message is-success' : 'cart-add-message'} role="status">{translate(message)} {message.startsWith('Ürün sepete') && <a href="/sepet">{translate('Sepete Git')}</a>}</p>}
      {hasVariants && selectedVariant && displayedPrice === null && displayedEstimate === null && (
        <QuoteRequestForm productName={productName} variantId={selectedVariant.id} unit={unit} initialName={initialName} initialEmail={initialEmail} />
      )}
    </>
  );
}