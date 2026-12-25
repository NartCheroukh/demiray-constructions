import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import LocaleText from '@/components/store/locale-text';
import ResilientImage from '@/components/store/resilient-image';
import LocalizedPrice from '@/components/store/localized-price';
import { getEurBaseDisplayPrice, getEurPriceEstimate, getEurSalePrice } from '@/lib/sale-currency';
import { getProductHref } from '@/lib/product-links';
import { isCableQuoteOnly } from '@/lib/cable-options';
import { formatBrandName, getElectricToolCardBrands, getFlooringCardBrands, getManualToolCardBrands, getProductDisplayBrand, getRequestedProductBrands, shouldHideProductBrand, withRequestedBrands } from '@/lib/product-card-brands';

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
    select: { url: true, isPrimary: true },
  },
  variants: {
    where: { isActive: true },
    select: { id: true, eurSalePrice: true, price: true, salePrice: true, eurPriceEstimate: true, eurPriceEstimateMetadata: true },
  },
} satisfies Prisma.ProductSelect;

export default function ProductCard({ product, priority = false, electricToolCategoryIds, manualToolCategoryIds }: { product: ProductCardData; priority?: boolean; electricToolCategoryIds?: ReadonlySet<string>; manualToolCategoryIds?: ReadonlySet<string> }) {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
  const isDevelopmentSample = product.sku.startsWith('DEV-');
  const cableQuoteOnly = isCableQuoteOnly(product.sku);
  const variantPrices = product.variants.flatMap((variant) => {
    const price = getEurSalePrice(product, variant);
    return price ? [price] : [];
  });
  const priceRange = product.sku.startsWith('BM-BX-') && new Set(variantPrices.map(v=>v.toString())).size > 1;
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
  const displayPrice = cableQuoteOnly ? getEurBaseDisplayPrice(product) : confirmedPrice ?? estimates?.amount ?? null;
  const isEstimateOnly = !isDevelopmentSample && !confirmedPrice && Boolean(estimates);
  const displayUnit = (isEstimateOnly ? estimates?.displayUnit ?? product.unit : product.unit).toLocaleLowerCase('tr-TR');
  const productHref = getProductHref(product.slug);
  const electricToolBrands = electricToolCategoryIds ? getElectricToolCardBrands(product, electricToolCategoryIds) : [];
  const manualToolBrands = manualToolCategoryIds ? getManualToolCardBrands(product, manualToolCategoryIds) : [];
  const flooringBrands = getFlooringCardBrands(product);
  const assignedBrand = getProductDisplayBrand(product);
  const requestedBrands = getRequestedProductBrands(product);
  const baseCardBrands: { name: string; logo: string | null }[] = manualToolBrands.length
    ? manualToolBrands.map((name) => ({ name, logo: null }))
    : requestedBrands.length
      ? requestedBrands.map((name) => ({ name, logo: null }))
    : shouldHideProductBrand(product)
    ? []
    : assignedBrand
      ? [assignedBrand]
      : (electricToolBrands.length ? electricToolBrands : flooringBrands).map((name) => ({ name, logo: null }));
  const cardBrands = manualToolBrands.length
    ? baseCardBrands
    : withRequestedBrands(product.name, baseCardBrands, product.sku);

  return (
    <article className="product-card">
      <Link className="product-card-media" href={productHref}>
        <span className="product-card-label" data-no-translate>{product.sku}</span>
        <ResilientImage
          src={image?.url?.startsWith('/api/media/') && !image.url.includes('?') ? image.url + '?view=card' : image?.url ?? '/product-image-placeholder-dark.svg'}
          fallbackSrc="/product-image-placeholder-dark.svg"
          showFailure
          alt={product.name}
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
            <span className="product-card-price-label" data-estimate={isEstimateOnly || undefined}><LocaleText>{cableQuoteOnly ? 'Ana ürün fiyatı' : priceRange ? 'Başlangıç fiyatı' : 'Fiyat'}</LocaleText>{!cableQuoteOnly && <> / <LocaleText>{displayUnit}</LocaleText></>}</span>
            <div className="product-card-price">{isDevelopmentSample ? <LocaleText>Bekleniyor</LocaleText> : displayPrice ? <LocalizedPrice value={displayPrice.toNumber()} currency="EUR" /> : <LocaleText>{cableQuoteOnly ? 'Fiyat sorunuz' : 'Fiyat İçin Teklif Al'}</LocaleText>}</div>
          </div>
          <span className={isDevelopmentSample || cableQuoteOnly ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
            <LocaleText>{cableQuoteOnly ? 'Stok teyit bekliyor' : isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}</LocaleText>
          </span>
        </div>
        <Link href={productHref} className="product-card-action">
          <ArrowRight size={15} strokeWidth={1.6} /><LocaleText>Ürün Detayı</LocaleText>
        </Link>
      </div>
    </article>
  );
}
