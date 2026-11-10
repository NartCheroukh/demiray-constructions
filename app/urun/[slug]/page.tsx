import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import ProductPurchase from '@/components/store/product-purchase';
import ProductCard from '@/components/store/product-card';
import ProductFavoriteButton from '@/components/store/product-favorite-button';
import QuoteRequestForm from '@/components/store/quote-request-form';
import { buildCategoryTree, findCategoryPathById, getCategoryHref } from '@/lib/categories';
import { authOptions } from '@/lib/auth';
import ProjectReviews from '@/components/store/project-reviews';

export default async function ProductPage({ params }: { params: { slug: string } }) {
  const product = await prisma.product.findUnique({
    where: { slug: params.slug },
    include: {
      brand: true,
      category: true,
      images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
      attributes: true,
      variants: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
    },
  });

  if (!product) {
    notFound();
  }

  const [relatedProducts, categoryRecords, session] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, id: { not: product.id }, categoryId: product.categoryId ?? undefined },
      include: { images: true, brand: true },
      take: 3,
    }),
    prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    getServerSession(authOptions),
  ]);
  const categoryPath = product.categoryId
    ? findCategoryPathById(buildCategoryTree(categoryRecords), product.categoryId)
    : null;
  const customerId = session?.user?.role === 'CUSTOMER' ? session.user.id : null;
  const favorite = customerId ? await prisma.wishlistItem.findFirst({ where: { productId: product.id, wishlist: { userId: customerId } }, select: { id: true } }) : null;
  const mainImage = product.images[0];
  const isDevelopmentSample = product.sku.startsWith('DEV-');

  return (
    <div className="container-shell product-page">
      <div className="breadcrumbs product-breadcrumbs">
        <Link href="/">Anasayfa</Link><span>/</span><Link href="/urunler">Ürünler</Link><span>/</span>
        {categoryPath?.map((category, index) => (
          <span className="breadcrumb-part" key={category.id}><span>/</span><Link href={getCategoryHref(categoryPath.slice(0, index + 1))}>{category.name}</Link></span>
        ))}
        <strong>{product.name}</strong>
      </div>

      <div className="product-detail-grid">
        <section className="product-gallery" aria-label="Ürün görselleri">
          <div className="product-gallery-main">
            <span className="product-card-label" data-no-translate>{product.sku}</span>
            <Image
              src={mainImage?.url ?? 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=1200&q=80'}
              alt={mainImage?.altText ?? product.name}
              fill
              priority
              sizes="(max-width: 800px) 100vw, 50vw"
              className="product-main-image"
            />
          </div>
          {product.images.length > 1 && (
            <div className="product-thumbnails">
              {product.images.map((image) => (
                <div className="product-thumbnail" key={image.id}>
                  <Image src={image.url} alt={image.altText ?? product.name} fill sizes="100px" />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="product-information">
          <p className="detail-category">{product.category?.name ?? 'İnşaat Malzemeleri'}</p>
          <h1>{product.name}</h1>
          <p className="detail-brand">Marka: <strong>{isDevelopmentSample ? 'Bilgi bekleniyor' : product.brand?.name ?? 'DEMİRAYTEDARİK.COM'}</strong><span>SKU: <span data-no-translate>{product.sku}</span></span></p>
          <div className="detail-divider" />
          {product.pricingMode === 'QUOTE_ONLY' ? (
            <>
              <p className="development-product-notice">Fiyat için bizimle iletişime geçin.</p>
              <QuoteRequestForm productName={product.name} initialName={session?.user?.name ?? undefined} initialEmail={session?.user?.email ?? undefined} />
            </>
          ) : (
            <ProductPurchase
              productId={product.id}
              sku={product.sku}
              currencyCode={product.currencyCode}
              price={product.salePrice ?? product.regularPrice}
              stock={product.stockQuantity}
              unit={product.unit}
              isDevelopmentSample={isDevelopmentSample}
              variantType={product.variantType ?? 'Ürün Seçeneği'}
              variants={product.variants.map((variant) => ({
                id: variant.id,
                name: variant.name,
                sku: variant.sku,
                imageUrl: variant.imageUrl,
                price: variant.salePrice ?? variant.price,
                stock: variant.stock,
              }))}
            />
          )}
          {product.customsShippingNote && <p className="customs-shipping-note">{product.customsShippingNote}</p>}
          <ProductFavoriteButton productId={product.id} isCustomer={Boolean(customerId)} initialFavorite={Boolean(favorite)} />

          <div className="product-description">
            <p className="detail-section-label">Açıklama</p>
            <p className="detail-description-copy">{product.description ?? product.shortDescription ?? 'Ürün açıklaması yakında eklenecektir.'}</p>
          </div>
          {product.attributes.length > 0 && (
            <div className="product-specifications">
              <h2>{product.name} Özellikleri</h2>
              <table>
                <tbody>
                  {product.attributes.map((attribute) => (
                    <tr key={attribute.id}><th>{attribute.key}</th><td>{attribute.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Link href="https://wa.me/905555555555" className="product-contact-link">Ürün hakkında bilgi alın <ArrowRight size={12} /></Link>
        </section>
      </div>

      <ProjectReviews productId={product.id} />

      {relatedProducts.length > 0 && (
        <section className="related-products">
          <div className="section-heading">
            <div><p className="eyebrow"><span />Aynı Kategoriden</p><h2>Benzer Ürünler</h2></div>
            <Link href="/urunler" className="section-link">Tümünü Gör <ArrowRight size={13} /></Link>
          </div>
          <div className="product-grid">
            {relatedProducts.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      )}
    </div>
  );
}
