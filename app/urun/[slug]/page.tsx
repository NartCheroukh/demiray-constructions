import { workwearDescriptions } from '@/lib/workwear-translations';
import { sizeRule, vestDescription, vestSku } from '@/lib/workwear';
import { getProductHref } from '@/lib/product-links';
import { structuredData } from '@/lib/storefront-navigation';
import { customerDefaults } from '@/lib/customer-defaults';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import {shoeModels,shoeSku} from '@/lib/shoe-models';
import { notFound,redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import ProductPurchase from '@/components/store/product-purchase';
import { ProductGallery, ProductVariantProvider, SelectedProductSku } from '@/components/store/product-variant-experience';
import ProductCard, { productCardSelect } from '@/components/store/product-card';
import ProductFavoriteButton from '@/components/store/product-favorite-button';
import QuoteRequestForm from '@/components/store/quote-request-form';
import CableQuote from '@/components/store/cable-quote';
import { buildCategoryTree, decodeSlugSegment, findCategoryPathById, getCategoryHref } from '@/lib/categories';
import { getActiveCategoryRecords } from '@/lib/categories-server';
import { getPhoneHref, getWhatsAppHref } from '@/lib/contact-links';
import { getSiteContactSettings } from '@/lib/site-settings';
import { authOptions } from '@/lib/auth';
import ProjectReviews from '@/components/store/project-reviews';
import LocaleText from '@/components/store/locale-text';
import ProductTranslationLoader from '@/components/store/product-translation-loader';
import { getEurBaseDisplayPrice, getEurPriceEstimate, getEurSalePrice } from '@/lib/sale-currency';
import { formatBrandName, getProductDisplayBrand, getRequestedProductBrands, withRequestedBrands } from '@/lib/product-card-brands';
import { isCableQuoteOnly } from '@/lib/cable-options';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeSlugSegment((await params).slug);
  const item = await prisma.product.findFirst({
    where: { slug, isActive: true, sku: { not: { startsWith: 'DEV-' } } },
    select: { name: true, seoTitle: true, seoDescription: true, shortDescription: true },
  });
  if (!item) return { robots: { index: false } };
  return {
    title: item.seoTitle?.trim() || item.name,
    description: item.seoDescription?.trim() || item.shortDescription?.trim() || item.name + ' için ürün özelliklerini inceleyin ve teklif alın.',
    alternates: { canonical: '/urun/' + encodeURIComponent(slug) },
  };
}

export default async function ProductPage(
  props: {
    params: Promise<{ slug: string }>;
    searchParams?: Promise<{ variant?: string | string[] }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const product = await prisma.product.findFirst({
    where: { slug: decodeSlugSegment(params.slug), isActive: true, sku: { not: { startsWith: 'DEV-' } } },
    include: {
      brand: true,
      category: true,
      images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
      attributes: true,
      variants: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
    },
  });

  if (!product) {
    const oldModel=shoeModels.find(m=>m.slug===decodeSlugSegment(params.slug));
    if (oldModel) {
      const parent=await prisma.product.findFirst({
        where:{sku:shoeSku,isActive:true},
        select:{slug:true,variants:{where:{isActive:true,sku:{startsWith:oldModel.sku+'-'}},orderBy:{sortOrder:'asc'},select:{id:true}}},
      });
      const requested=Array.isArray(searchParams?.variant)?searchParams.variant[0]:searchParams?.variant;
      const chosen=parent?.variants.find(v=>v.id===requested)??parent?.variants[0];
      if(parent && chosen) redirect(getProductHref(parent.slug)+'?variant='+encodeURIComponent(chosen.id));
    }
    notFound();
  }

  const [relatedProducts, categoryRecords, session, contactSettings] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, sku: { not: { startsWith: 'DEV-' } }, id: { not: product.id }, categoryId: product.categoryId ?? undefined },
      select: productCardSelect,
      take: 3,
    }),
    getActiveCategoryRecords(),
    getServerSession(authOptions),
    getSiteContactSettings(),
  ]);
  const categoryPath = product.categoryId
    ? findCategoryPathById(buildCategoryTree(categoryRecords), product.categoryId)
    : null;
  const isManualToolCategory = Boolean(categoryPath?.some((category) => category.slug === 'el-aletleri'));
  const manualToolCategoryIds = isManualToolCategory && product.categoryId
    ? new Set([product.categoryId])
    : new Set<string>();
  const customerId = session?.user?.role === 'CUSTOMER' ? session.user.id : null;
  const defaults = await customerDefaults(customerId);
  const favorite = customerId ? await prisma.wishlistItem.findFirst({ where: { productId: product.id, wishlist: { userId: customerId } }, select: { id: true } }) : null;
  const isDevelopmentSample = product.sku.startsWith('DEV-');
  const displayBrand = getProductDisplayBrand(product);
  const requestedBrands = getRequestedProductBrands(product);
  const displayBrandNames = isManualToolCategory
    ? ['İzeltaş', 'Nippy'].map(formatBrandName)
    : withRequestedBrands(product.name,
      (requestedBrands.length ? requestedBrands : displayBrand ? [displayBrand.name] : []).map((name) => ({ name })),
    ).map((brand) => formatBrandName(brand.name));
  const variants = product.variants.map((variant) => ({
    id: variant.id,
    name: variant.name,
    sku: variant.sku,
    imageUrl: variant.imageUrl,
    price: getEurSalePrice(product, variant)?.toNumber() ?? null,
    estimate: getEurPriceEstimate(product, variant)?.amount.toNumber() ?? null,
    estimateUnit: getEurPriceEstimate(product, variant)?.displayUnit ?? null,
    stock: variant.stock,
  }));
  const requestedVariantId = Array.isArray(searchParams?.variant)
    ? searchParams.variant[0]
    : searchParams?.variant;
  const initialVariantId = variants.find((variant) => variant.id === requestedVariantId)?.id
    ?? variants[0]?.id
    ?? '';
  const description = product.description?.trim() || product.shortDescription?.trim()
    || (Object.hasOwn(workwearDescriptions, product.sku) ? workwearDescriptions[product.sku] : '');
  const productPrice = getEurSalePrice(product);
  const productEstimate = getEurPriceEstimate(product);
  const hasAvailablePrice = variants.length
    ? variants.some((variant) => variant.price !== null || variant.estimate !== null)
    : Boolean(productPrice || productEstimate);
  const contact = contactSettings.phoneContacts.find((item) => item.countryCode === 'TR' && getWhatsAppHref(item))
    ?? contactSettings.phoneContacts.find((item) => getWhatsAppHref(item))
    ?? contactSettings.phoneContacts.find((item) => item.phone.trim());
  const contactHref = contact ? getWhatsAppHref(contact) ?? getPhoneHref(contact) : null;

  return (
    <div className="container-shell product-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Product', name: product.name, sku: product.sku,
            url: 'https://demiraytedarik.com' + getProductHref(product.slug),
            category: product.category?.name,
            description: description || undefined,
            image: product.images.flatMap(({ url }) => {
              try {
                const image = new URL(url, 'https://demiraytedarik.com');
                return image.protocol === 'https:' ? [image.href] : [];
              } catch { return []; }
            }),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { name: 'Anasayfa', href: '/' }, { name: 'Ürünler', href: '/urunler' },
              ...(categoryPath ?? []).map((entry, index, path) => ({ name: entry.name, href: getCategoryHref(path.slice(0,index+1)) })),
              { name: product.name, href: getProductHref(product.slug) },
            ].map(({name,href},index) => ({
              '@type': 'ListItem', position: index+1, name, item: 'https://demiraytedarik.com' + href,
            })),
          },
        ],
      }) }} />
      <ProductTranslationLoader slug={product.slug} />
      <div className="breadcrumbs product-breadcrumbs">
        <Link href="/"><LocaleText>Anasayfa</LocaleText></Link><span>/</span><Link href="/urunler"><LocaleText>Ürünler</LocaleText></Link>
        {categoryPath?.map((category, index) => (
          <span className="breadcrumb-part" key={category.id}><span>/</span><Link href={getCategoryHref(categoryPath.slice(0, index + 1))}><LocaleText>{category.name}</LocaleText></Link></span>
        ))}
        <span>/</span><strong><LocaleText productName>{product.name}</LocaleText></strong>
      </div>

      <ProductVariantProvider variants={sizeRule(product.sku) ? [] : variants} initialVariantId={initialVariantId}>
        <div className="product-detail-grid">
          <ProductGallery
            productName={product.name}
            productSku={product.sku}
            images={product.images.map(({ id, url, altText }) => ({ id, url, altText }))}
          />

          <section className="product-information">
          <p className="detail-category"><LocaleText>{product.category?.name ?? 'İnşaat Malzemeleri'}</LocaleText></p>
          <h1><LocaleText productName>{product.name}</LocaleText></h1>
          <p className="detail-brand">{displayBrandNames.length > 0 && <><LocaleText>Marka:</LocaleText> <strong data-no-translate>{displayBrandNames.join(' / ')}</strong></>}<span><LocaleText>SKU:</LocaleText> <SelectedProductSku productSku={product.sku} /></span></p>
          <div className="detail-divider" />
          {isCableQuoteOnly(product.sku) ? (
            <CableQuote productId={product.id} productName={product.name} basePrice={getEurBaseDisplayPrice(product)?.toNumber() ?? null} contact={defaults} initialName={session?.user?.name ?? undefined} initialEmail={session?.user?.email ?? undefined} />
          ) : !isDevelopmentSample && !hasAvailablePrice && variants.length === 0 ? (
            <>
              <p className="development-product-notice">Fiyat için bizimle iletişime geçin.</p>
              <QuoteRequestForm productId={product.id} productName={product.name} unit={product.unit} contact={defaults} initialName={session?.user?.name ?? undefined} initialEmail={session?.user?.email ?? undefined} />
            </>
          ) : (
            <ProductPurchase
              productId={product.id}
              productName={product.name}
              contact={defaults} initialName={session?.user?.name ?? undefined}
              initialEmail={session?.user?.email ?? undefined}
              sku={product.sku}
              currencyCode="EUR"
              price={productPrice?.toNumber() ?? null}
              estimate={productEstimate?.amount.toNumber() ?? null}
              estimateUnit={productEstimate?.displayUnit ?? null}
              stock={product.stockQuantity}
              unit={product.unit}
              stockUnit={product.stockUnit}
              isDevelopmentSample={isDevelopmentSample}
              variantType={product.variantType ?? 'Ürün Seçeneği'}
              variants={variants}
            />
          )}
          {product.customsShippingNote && <p className="customs-shipping-note"><LocaleText>{product.customsShippingNote}</LocaleText></p>}
          <ProductFavoriteButton productId={product.id} isCustomer={Boolean(customerId)} initialFavorite={Boolean(favorite)} />

          {!(product.sku === vestSku && product.description === vestDescription) && description && <div className="product-description">
            <p className="detail-section-label"><LocaleText>Açıklama</LocaleText></p>
            <p className="detail-description-copy"><LocaleText>{description}</LocaleText></p>
          </div>}
          {product.attributes.length > 0 && (
            <div className="product-specifications">
              <h2><LocaleText productName>{product.name}</LocaleText> <LocaleText>Özellikleri</LocaleText></h2>
              <table>
                <tbody>
                  {product.attributes.map((attribute) => (
                    <tr key={attribute.id}><th><LocaleText>{attribute.key}</LocaleText></th><td><LocaleText>{attribute.value}</LocaleText></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {contactHref && <a href={contactHref} className="product-contact-link"><LocaleText>Ürün hakkında bilgi alın</LocaleText> <ArrowRight size={12} /></a>}
          </section>
        </div>
      </ProductVariantProvider>

      <ProjectReviews productId={product.id} />

      {relatedProducts.length > 0 && (
        <section className="related-products">
          <div className="section-heading">
            <div><p className="eyebrow"><span /><LocaleText>Aynı Kategoriden</LocaleText></p><h2><LocaleText>Benzer Ürünler</LocaleText></h2></div>
            <Link href="/urunler" className="section-link"><LocaleText>Tümünü Gör</LocaleText> <ArrowRight size={13} /></Link>
          </div>
          <div className="product-grid">
            {relatedProducts.map((item) => <ProductCard key={item.id} product={item} manualToolCategoryIds={manualToolCategoryIds} />)}
          </div>
        </section>
      )}
    </div>
  );
}
