import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ProductCard from '../components/store/product-card';
import SiteLocaleProvider from '../components/store/site-locale-provider';
import { getFlooringCardBrands } from './product-card-brands';

const product: ComponentProps<typeof ProductCard>['product'] = {
  id: 'layout-test',
  name: 'Layout validation product',
  slug: 'layout-validation-product',
  sku: 'LAYOUT-001',
  unit: 'adet',
  stockUnit: 'adet',
  stockQuantity: 10,
  categoryId: null,
  isActive: true,
  currencyCode: 'EUR',
  pricingMode: 'FIXED',
  regularPrice: 10,
  salePrice: null,
  eurSalePrice: null,
  eurPriceEstimate: null,
  eurPriceEstimateMetadata: null,
  sortOrder: 0,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  brand: null,
  images: [],
  variants: [],
};

function renderCard(value: typeof product, manualToolCategoryIds?: ReadonlySet<string>) {
  const props: ComponentProps<typeof SiteLocaleProvider> = {
    initialLocale: 'tr',
    initialTranslations: {},
    activeLocales: ['tr'],
    children: createElement(ProductCard, { product: value, manualToolCategoryIds }),
  };
  return renderToStaticMarkup(createElement(SiteLocaleProvider, props));
}

test('renders the complete assigned brand directly below the product name and before pricing', () => {
  const name = 'Layout validation product with a long name '.repeat(5).trim();
  const brand = 'Long assigned brand with no truncation '.repeat(6).trim();
  const html = renderCard({ ...product, name, brand: { name: brand, logo: null, isActive: true } });
  const namePosition = html.indexOf('class="product-card-name"');
  const brandPosition = html.indexOf('class="product-card-brands"');
  const pricePosition = html.indexOf('class="product-card-price-row"');
  assert.ok(namePosition >= 0 && brandPosition > namePosition && pricePosition > brandPosition);
  assert.ok(html.includes(brand.toLocaleLowerCase('tr-TR')));
  assert.equal(html.split(brand.toLocaleLowerCase('tr-TR')).length - 1, 1);
  assert.ok(html.includes('long name layout validation product'));
});

test('keeps supplemental brands and shows DEMİRAY on products without an assigned brand', () => {
  const ceramic = { ...product, name: 'Seramik Kaplama' };
  const brandedHtml = renderCard(ceramic);
  for (const brand of getFlooringCardBrands(ceramic)) {
    const displayedBrand = brand.toLocaleLowerCase('tr-TR');
    assert.ok(brandedHtml.indexOf(displayedBrand) < brandedHtml.indexOf('class="product-card-price-row"'));
    assert.ok(brandedHtml.includes(displayedBrand));
  }
  const unbrandedHtml = renderCard(product);
  assert.ok(unbrandedHtml.includes('demiray'));
  assert.ok(unbrandedHtml.includes('class="product-card-summary"'));
  assert.ok(unbrandedHtml.includes('class="product-card-price-row"'));
  assert.ok(unbrandedHtml.includes('class="product-card-action"'));
});

test('renders approved multi-brand and engineered flooring labels before pricing', () => {
  const bathroom = renderCard({
    ...product,
    id: 'cmv0wfg0f0006wdsvwcnqt1i8',
    sku: 'BW-010',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.ok(bathroom.indexOf('vitra') < bathroom.indexOf('e.c.a.'));
  assert.ok(bathroom.indexOf('e.c.a.') < bathroom.indexOf('class="product-card-price-row"'));
  assert.ok(!bathroom.includes('Existing brand'));
  assert.match(bathroom, /class="product-card-brands" data-no-translate/);

  const engineered = renderCard({ ...product, id: 'cmv6dh4hy000d14ldkktyjd64', sku: 'ZK-100', name: 'Lamine parke' });
  assert.ok(engineered.includes('şerifoğlu'));
});

test('renders name-matched brands in the requested order on the product card', () => {
  const html = renderCard({ ...product, name: 'İç Cephe Duvar Boyası' });
  assert.ok(html.indexOf('jotun') > html.indexOf('class="product-card-brands"'));
  assert.ok(html.indexOf('jotun') < html.indexOf('filli boya'));
  assert.ok(html.indexOf('filli boya') < html.indexOf('demiray'));
  assert.ok(html.indexOf('demiray') < html.indexOf('class="product-card-price-row"'));
});

test('renders only the requested brands for a photocell door', () => {
  const html = renderCard({
    ...product,
    name: 'Fotoselli Kapı',
    sku: 'DC-070',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.match(html, /asaş/);
  assert.match(html, /demiray/);
  assert.doesNotMatch(html, /vari[oö]door|düzcedoor|existing brand/i);
});

test('renders only Kale and Demiray for a door hinge', () => {
  const html = renderCard({
    ...product,
    name: 'Kapı Menteşesi',
    sku: 'DC-070',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.match(html, /kale/);
  assert.match(html, /demiray/);
  assert.doesNotMatch(html, /vari[oö]door|düzcedoor|existing brand/i);
});

test('routes stocked catalog products to product details instead of adding them directly to cart', () => {
  const html = renderCard({ ...product, stockQuantity: 5, regularPrice: 10 });
  assert.match(html, /<a class="product-card-action" href="\/urun\/layout-validation-product">/);
  assert.match(html, /Ürün Detayı/);
  assert.doesNotMatch(html, /Sepete Ekle|Stokta Yok|Teklif İste/);
});

test('shows only İzeltaş and Nippy on hand-tool product cards', () => {
  const html = renderCard({
    ...product,
    categoryId: 'manual-tools',
    sku: 'EAL-010',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  }, new Set(['manual-tools']));
  assert.ok(html.includes('izeltaş'));
  assert.ok(html.includes('nippy'));
  assert.ok(!html.includes('demiray'));
  assert.ok(!html.includes('Existing brand'));
});
