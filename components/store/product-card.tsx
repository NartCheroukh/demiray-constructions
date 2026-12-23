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
import { formatBrandName, getElectricToolCardBrands, getFlooringCardBrands, getProductDisplayBrand, getRequestedProductBrands, shouldHideProductBrand, withRequestedBrands } from '@/lib/product-card-brands';

type ProductCardData = Prisma.ProductGetPayload<{ select: typeof productCardSelect }>;

// Shared minimal shape for every storefront product-card query: only the fields
// the card and its pricing/brand helpers read, and only the primary image.
export const productCardSelect = {
  id: true,
  name: true,
  slug: true,
  sku: true,
  unit: true,
  stockUnit: true,
  stockQuantity: true,
  categoryId: true,
  isActive: true,
  currencyCode: true,
  pricingMode: true,
  regularPrice: true,
  salePrice: true,
  eurSalePrice: true,
  eurPriceEstimate: true,
  eurPriceEstimateMetadata: true,
  sortOrder: true,
  createdAt: true,
  brand: { select: { name: true, logo: true, isActive: true } },
  images: {
    orderBy: [{ isPrimary: 'desc' as const }, { sortOrder: 'asc' as const }],
    take: 1,
    select: { url: true, altText: true, isPrimary: true },
  },
  variants: {
    where: { isActive: true },
    select: { id: true, eurSalePrice: true, price: true, salePrice: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true },
  },
} satisfies Prisma.ProductSelect;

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
  const assignedBrand = getProductDisplayBrand(product);
  const requestedBrands = getRequestedProductBrands(product);
  const baseCardBrands: { name: string; logo: string | null }[] = requestedBrands.length
    ? requestedBrands.map((name) => ({ name, logo: null }))
    : shouldHideProductBrand(product)
    ? []
    : assignedBrand
      ? [assignedBrand]
      : (electricToolBrands.length ? electricToolBrands : flooringBrands).map((name) => ({ name, logo: null }));
  const cardBrands = withRequestedBrands(product.name, baseCardBrands, product.sku);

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
        <div className="product-card-summary">
          <Link href={productHref} className="product-card-name"><LocaleText productName>{product.name}</LocaleText></Link>
          {cardBrands.length > 0 && (
            <div className="product-card-brands" data-no-translate>
              {cardBrands.map((brand) => (
                <span className="product-card-brand" key={brand.name}>
                  {brand.logo && <ResilientImage src={brand.logo} alt="" width={72} height={28} className="product-card-brand-logo" fallbackSrc="/product-image-placeholder-dark.svg" />}
                  <span>{formatBrandName(brand.name)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="product-card-price-row">
          <div>
            <span className="product-card-price-label"><LocaleText>Fiyat</LocaleText> / <span data-no-translate>{displayUnit}</span></span>
            <div className="product-card-price">{isDevelopmentSample ? <LocaleText>Bekleniyor</LocaleText> : displayPrice ? <LocalizedPrice value={displayPrice.toNumber()} currency="EUR" /> : <LocaleText>Fiyat İçin Teklif Al</LocaleText>}</div>
          </div>
          <span className={isDevelopmentSample ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
            <LocaleText>{isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}</LocaleText>
          </span>
        </div>
        <p className="product-card-estimate-note" aria-hidden={isEstimateOnly ? undefined : true}>
          {isEstimateOnly && <LocaleText>Bilgilendirme amaçlı; satın alma kapalı.</LocaleText>}
        </p>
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