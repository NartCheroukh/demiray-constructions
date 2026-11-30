import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import LocaleText from '@/components/store/locale-text';
import ResilientImage from '@/components/store/resilient-image';
import ProductCardAddButton from '@/components/store/product-card-add-button';
import LocalizedPrice from '@/components/store/localized-price';
import { getEurSalePrice } from '@/lib/sale-currency';
import { isCartUnitSupported } from '@/lib/sale-unit';
import { getProductHref } from '@/lib/product-links';

type ProductCardData = Prisma.ProductGetPayload<{
  include: {
    brand: true;
    images: true;
    variants: { where: { isActive: true }; select: { id: true; eurSalePrice: true; price: true; salePrice: true } };
  };
}>;

export default function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
  const isDevelopmentSample = product.sku.startsWith('DEV-');
  const variantPrices = product.variants.flatMap((variant) => {
    const price = getEurSalePrice(product, variant);
    return price ? [price] : [];
  });
  const price = product.variants.length ? variantPrices.reduce<typeof variantPrices[number] | null>((lowest, current) => !lowest || current.lt(lowest) ? current : lowest, null) : getEurSalePrice(product);
  const isQuoteOnly = !isDevelopmentSample && !price;
  const productHref = getProductHref(product.slug);

  return (
    <article className="product-card">
      <Link className="product-card-media" href={productHref}>
        <span className="product-card-label" data-no-translate>{product.sku}</span>
        <ResilientImage
          src={image?.url ?? '/product-image-placeholder-dark.svg'}
          fallbackSrc="/product-image-placeholder-dark.svg"
          showFailure
          alt={image?.altText ?? product.name}
          fill
          priority={priority}
          sizes="(max-width: 760px) 50vw, (max-width: 1100px) 33vw, 280px"
          className="product-card-image"
        />
      </Link>
      <div className="product-card-body">
        <div className="product-card-brand">{isDevelopmentSample ? <LocaleText>GELİŞTİRME ÖRNEĞİ</LocaleText> : <span data-no-translate>{product.brand?.name ?? 'DEMİRAYTEDARİK.COM'}</span>}</div>
        <Link href={productHref} className="product-card-name"><LocaleText>{product.name}</LocaleText></Link>
        <div className="product-card-price-row">
          <div>
            <span className="product-card-price-label"><LocaleText>{isDevelopmentSample ? 'Resmi fiyat' : 'Fiyat'}</LocaleText></span>
            <div className="product-card-price">{isDevelopmentSample ? <LocaleText>Bekleniyor</LocaleText> : !price ? <LocaleText>Fiyat İçin Teklif Al</LocaleText> : <><LocalizedPrice value={price.toNumber()} currency="EUR" />{product.unit !== 'adet' && <> / <span data-no-translate>{product.unit}</span></>}</>}</div>
          </div>
          {!isQuoteOnly && (isDevelopmentSample || isCartUnitSupported(product.unit)) && (
            <span className={isDevelopmentSample ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
              <LocaleText>{isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}</LocaleText>
            </span>
          )}
        </div>
        {isDevelopmentSample ? (
          <Link href={productHref} className="product-card-action">
            <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Ürün Detayı</LocaleText>
          </Link>
        ) : isQuoteOnly ? (
          <Link href={`${productHref}#teklif-iste`} className="product-card-action">
            <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Teklif İste</LocaleText>
          </Link>
        ) : product.variants.length > 0 ? (
          <Link href={productHref} className="product-card-action">
            <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Seçenekleri Gör</LocaleText>
          </Link>
        ) : !isCartUnitSupported(product.unit) ? (
          <Link href={productHref} className="product-card-action">
            <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Ürün Detayı</LocaleText>
          </Link>
        ) : product.stockQuantity > 0 ? (
          <ProductCardAddButton productId={product.id} />
        ) : (
          <button className="product-card-action" type="button" disabled>
            <ShoppingCart size={15} strokeWidth={1.6} /><LocaleText>Stokta Yok</LocaleText>
          </button>
        )}
      </div>
    </article>
  );
}