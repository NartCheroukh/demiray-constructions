import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import LocaleText from '@/components/store/locale-text';
import ResilientImage from '@/components/store/resilient-image';
import ProductCardAddButton from '@/components/store/product-card-add-button';
import LocalizedPrice from '@/components/store/localized-price';
import { getEurPriceEstimate, getEurSalePrice } from '@/lib/sale-currency';
import { isStockUnitCompatible } from '@/lib/sale-unit';
import { getProductHref } from '@/lib/product-links';
import { getElectricToolCardBrands, getFlooringCardBrands } from '@/lib/product-card-brands';

type ProductCardData = Prisma.ProductGetPayload<{
  include: {
    brand: true;
    images: true;
    variants: { where: { isActive: true }; select: { id: true; eurSalePrice: true; price: true; salePrice: true; eurPriceEstimate: true; eurPriceEstimateMetadata: true } };
  };
}>;

export default function ProductCard({ product, priority = false, detailsInsteadOfCart = false, electricToolCategoryIds }: { product: ProductCardData; priority?: boolean; detailsInsteadOfCart?: boolean; electricToolCategoryIds?: ReadonlySet<string> }) {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
  const isDevelopmentSample = product.sku.startsWith('DEV-');
  const variantPrices = product.variants.flatMap((variant) => {
    const price = getEurSalePrice(product, variant);
    return price ? [price] : [];
  });
  const confirmedPrice = product.variants.length
    ? variantPrices.reduce<typeof variantPrices[number] | null>((lowest, current) => !lowest || current.lt(lowest) ? current : lowest, null)
    : getEurSalePrice(product);
  const variantEstimates = isDevelopmentSample ? [] : product.variants.flatMap((variant) => {
    const estimate = getEurPriceEstimate(product, variant);
    return estimate ? [estimate] : [];
  });
  const estimates = isDevelopmentSample
    ? null
    : product.variants.length
      ? variantEstimates.reduce<typeof variantEstimates[number] | null>((lowest, current) => !lowest || current.amount.lt(lowest.amount) ? current : lowest, null)
      : getEurPriceEstimate(product);
  const displayPrice = confirmedPrice ?? estimates?.amount ?? null;
  const isQuoteOnly = !isDevelopmentSample && !confirmedPrice && !estimates;
  const isEstimateOnly = !isDevelopmentSample && !confirmedPrice && Boolean(estimates);
  const displayUnit = (isEstimateOnly ? estimates?.displayUnit ?? product.unit : product.unit).toLocaleLowerCase('tr-TR');
  const productHref = getProductHref(product.slug);
  const electricToolBrands = electricToolCategoryIds ? getElectricToolCardBrands(product, electricToolCategoryIds) : [];
  const flooringBrands = getFlooringCardBrands(product);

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
        <Link href={productHref} className="product-card-name"><LocaleText productName>{product.name}</LocaleText></Link>
        {electricToolBrands.length > 0 && (
          <div className="product-card-tool-brands" data-no-translate>
            {electricToolBrands.map((brand) => <span key={brand}>{brand}</span>)}
          </div>
        )}
        {flooringBrands.length > 0 && (
          <div className="product-card-tool-brands" data-no-translate>
            {flooringBrands.map((brand) => <span key={brand}>{brand}</span>)}
          </div>
        )}
        <div className="product-card-price-row">
          <div>
            <span className="product-card-price-label"><LocaleText>Fiyat</LocaleText> / <span data-no-translate>{displayUnit}</span></span>
            <div className="product-card-price">{isDevelopmentSample ? <LocaleText>Bekleniyor</LocaleText> : displayPrice ? <LocalizedPrice value={displayPrice.toNumber()} currency="EUR" /> : <LocaleText>Fiyat İçin Teklif Al</LocaleText>}</div>
            {isEstimateOnly && <p className="product-card-estimate-note"><LocaleText>Bilgilendirme amaçlı; satın alma kapalı.</LocaleText></p>}
          </div>
          <span className={isDevelopmentSample ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
            <LocaleText>{isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}</LocaleText>
          </span>
        </div>
        {product.brand?.name && !isDevelopmentSample && (
          <div className="product-card-brand" data-no-translate>{product.brand.name}</div>
        )}
        {isDevelopmentSample || detailsInsteadOfCart ? (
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
        ) : isEstimateOnly ? (
          <Link href={productHref} className="product-card-action">
            <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Ürün Detayı</LocaleText>
          </Link>
        ) : !isStockUnitCompatible(product.unit, product.stockUnit) ? (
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