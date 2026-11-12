import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import { formatPrice } from '@/lib/utils';
import LocaleText from '@/components/store/locale-text';
import ResilientImage from '@/components/store/resilient-image';

type ProductCardData = Prisma.ProductGetPayload<{
  include: { brand: true; images: true };
}>;

export default function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
  const isDevelopmentSample = product.sku.startsWith('DEV-');
  const isQuoteOnly = product.pricingMode === 'QUOTE_ONLY';

  return (
    <article className="product-card">
      <Link className="product-card-media" href={`/urun/${product.slug}`}>
        <span className="product-card-label" data-no-translate>{product.sku}</span>
        <ResilientImage
          src={image?.url ?? '/product-image-placeholder-dark.svg'}
          fallbackSrc="/product-image-placeholder-dark.svg"
          showFailure
          alt={image?.altText ?? product.name}
          fill
          priority={priority}
          sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 380px"
          className="product-card-image"
        />
      </Link>
      <div className="product-card-body">
        <div className="product-card-brand">{isDevelopmentSample ? <LocaleText>GELİŞTİRME ÖRNEĞİ</LocaleText> : <span data-no-translate>{product.brand?.name ?? 'DEMİRAYTEDARİK.COM'}</span>}</div>
        <Link href={`/urun/${product.slug}`} className="product-card-name"><LocaleText>{product.name}</LocaleText></Link>
        <div className="product-card-price-row">
          <div>
            <span className="product-card-price-label"><LocaleText>{isDevelopmentSample ? 'Resmi fiyat' : 'Fiyat'}</LocaleText></span>
            <div className="product-card-price">{isDevelopmentSample ? <LocaleText>Bekleniyor</LocaleText> : isQuoteOnly ? <LocaleText>Fiyat İçin Teklif Al</LocaleText> : formatPrice(product.salePrice ?? product.regularPrice, product.currencyCode)}</div>
          </div>
          {!isQuoteOnly && (
            <span className={isDevelopmentSample ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
              <LocaleText>{isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}</LocaleText>
            </span>
          )}
        </div>
        <Link href={isQuoteOnly ? `/urun/${product.slug}#teklif-iste` : `/urun/${product.slug}`} className="product-card-action">
          {isDevelopmentSample || isQuoteOnly ? <ArrowRight size={13} strokeWidth={1.6} /> : <ShoppingCart size={13} strokeWidth={1.6} />}
          <LocaleText>{isDevelopmentSample ? 'Ürün Detayı' : isQuoteOnly ? 'TEKLİF İSTE' : 'Sepete Ekle'}</LocaleText>
        </Link>
      </div>
    </article>
  );
}