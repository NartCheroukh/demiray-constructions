import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import type { Prisma } from '@prisma/client';
import { formatPrice } from '@/lib/utils';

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
        <span className="product-card-label">{isDevelopmentSample ? 'ÖRNEK KAYIT' : product.categoryId ? 'ÜRÜN' : 'STEEL'}</span>
        <Image
          src={image?.url ?? 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80'}
          alt={image?.altText ?? product.name}
          fill
          priority={priority}
          sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 380px"
          className="product-card-image"
        />
      </Link>
      <div className="product-card-body">
        <div className="product-card-brand">{isDevelopmentSample ? 'GELİŞTİRME ÖRNEĞİ' : product.brand?.name ?? 'DEMİRAY CONSTRUCTION'}</div>
        <Link href={`/urun/${product.slug}`} className="product-card-name">{product.name}</Link>
        <div className="product-card-price-row">
          <div>
            <span className="product-card-price-label">{isDevelopmentSample ? 'Resmi fiyat' : 'Fiyat'}</span>
            <div className="product-card-price">{isDevelopmentSample ? 'Bekleniyor' : isQuoteOnly ? 'Fiyat İçin Teklif Al' : formatPrice(product.salePrice ?? product.regularPrice)}</div>
          </div>
          {!isQuoteOnly && (
            <span className={isDevelopmentSample ? 'product-stock is-sample' : product.stockQuantity > 0 ? 'product-stock' : 'product-stock is-empty'}>
              {isDevelopmentSample ? 'Örnek kayıt' : product.stockQuantity > 0 ? 'Stokta' : 'Tükendi'}
            </span>
          )}
        </div>
        <Link href={isQuoteOnly ? `/urun/${product.slug}#teklif-iste` : `/urun/${product.slug}`} className="product-card-action">
          {isDevelopmentSample || isQuoteOnly ? <ArrowRight size={13} strokeWidth={1.6} /> : <ShoppingCart size={13} strokeWidth={1.6} />}
          {isDevelopmentSample ? 'Ürün Detayı' : isQuoteOnly ? 'TEKLİF İSTE' : 'Sepete Ekle'}
        </Link>
      </div>
    </article>
  );
}