'use client';

import {shoeGallery,shoeSku} from '@/lib/shoe-models';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import ResilientImage from '@/components/store/resilient-image';

export type ProductVariantOption = {
  id: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  price: number | null;
  estimate: number | null;
  estimateUnit: string | null;
  stock: number;
};

type ProductImageOption = {
  id: string;
  url: string;
  altText: string | null;
};

type ProductVariantContextValue = {
  selectedVariant: ProductVariantOption | undefined;
  selectVariant: (id: string) => void;
};

const ProductVariantContext = createContext<ProductVariantContextValue | null>(null);

export function ProductVariantProvider({
  variants,
  initialVariantId,
  children,
}: {
  variants: ProductVariantOption[];
  initialVariantId: string;
  children: ReactNode;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariantId);
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId);

  // Let Next track the current shoe URL through cart revalidation.
  const shoe = selectedVariant?.sku?.startsWith('BM-') || selectedVariant?.sku?.startsWith('CG-170-') || false;
  useEffect(() => {
    const syncFromUrl = () => {
      const requestedId = new URLSearchParams(window.location.search).get('variant');
      const resolvedId = variants.find((variant) => variant.id === requestedId)?.id ?? variants[0]?.id ?? '';
      setSelectedVariantId(resolvedId);
      if (resolvedId && requestedId !== resolvedId) {
        const url = new URL(window.location.href);
        url.searchParams.set('variant', resolvedId);
        window.history.replaceState(shoe ? null : window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
    };

    window.addEventListener('popstate', syncFromUrl);
    syncFromUrl();
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [variants,shoe]);

  const selectVariant = (id: string) => {
    if (!variants.some((variant) => variant.id === id) || id === selectedVariantId) return;

    setSelectedVariantId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('variant', id);
    window.history.pushState(shoe ? null : window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };

  return (
    <ProductVariantContext.Provider value={{ selectedVariant, selectVariant }}>
      {children}
    </ProductVariantContext.Provider>
  );
}

export function useProductVariant() {
  const context = useContext(ProductVariantContext);
  if (!context) throw new Error('ProductVariantProvider is missing.');
  return context;
}

export function ProductGallery({
  productName,
  productSku,
  images,
}: {
  productName: string;
  productSku: string;
  images: ProductImageOption[];
}) {
  const { selectedVariant } = useProductVariant();
  const {translate} = useSiteLocale();
  const imageLabel = translate(productName) + (selectedVariant ? ' · ' + translate(selectedVariant.name) : '');
  const [activeImageUrl, setActiveImageUrl] = useState('');
  const gallery=productSku===shoeSku && selectedVariant?.imageUrl
    ? shoeGallery(images,selectedVariant.imageUrl) : [];
  const variantImages = gallery.length ? gallery : selectedVariant?.imageUrl
    ? [{
      id: `variant-${selectedVariant.id}`,
      url: selectedVariant.imageUrl,
      altText: `${productName} - ${selectedVariant.name}`,
    }]
    : images;

  useEffect(() => setActiveImageUrl(''), [selectedVariant?.id]);

  const activeImage = variantImages.find((image) => image.url === activeImageUrl) ?? variantImages[0];
  const imageUrl = activeImage?.url ?? '/product-image-placeholder-dark.svg';
  const initialImageUrl = useRef(imageUrl).current;

  return (
    <section className="product-gallery" aria-label="Ürün görselleri">
      <div className="product-gallery-main">
        <span className="product-card-label" data-no-translate>{selectedVariant?.sku ?? productSku}</span>
        <ResilientImage
          key={imageUrl}
          src={imageUrl}
          fallbackSrc="/product-image-placeholder-dark.svg"
          showFailure
          alt={imageLabel}
          fill
          priority={imageUrl === initialImageUrl}
          sizes="(max-width: 800px) 100vw, 50vw"
          className="product-main-image"
        />
      </div>
      {variantImages.length > 1 && (
        <div className="product-thumbnails">
          {variantImages.map((image,index) => (
            <button
              className="product-thumbnail"
              key={image.id}
              type="button"
              aria-label={`${imageLabel} · ${index+1} / ${variantImages.length}`}
              aria-pressed={image.url === imageUrl}
              onClick={() => setActiveImageUrl(image.url)}
            >
              <ResilientImage src={image.url} fallbackSrc="/product-image-placeholder-dark.svg" showFailure alt="" fill sizes="100px" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function SelectedProductSku({ productSku }: { productSku: string }) {
  const { selectedVariant } = useProductVariant();
  return <span data-no-translate>{selectedVariant?.sku ?? productSku}</span>;
}
