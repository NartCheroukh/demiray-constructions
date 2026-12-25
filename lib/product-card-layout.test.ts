import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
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

test('renders only Delta Tuğla and Kılıç Tuğla for red bricks', () => {
  const html = renderCard({
    ...product,
    name: 'Kırmızı Tuğla',
    sku: 'DC-070',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.match(html, /delta tuğla/);
  assert.match(html, /kılıç tuğla/);
  assert.doesNotMatch(html, /demiray|vari[oö]door|düzcedoor|existing brand/i);
});

test('renders red-brick brands on the catalog clay brick product', () => {
  const html = renderCard({
    ...product,
    name: 'Toprak Tuğla',
    sku: 'DCM-010',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.match(html, /delta tuğla/);
  assert.match(html, /kılıç tuğla/);
  assert.doesNotMatch(html, /demiray|existing brand/i);
});

test('renders red-brick brands on the pictured chimney brick without changing aerated concrete', () => {
  const chimney = renderCard({ ...product, name: 'Baca Tuğlası', sku: 'DCM-050' });
  assert.match(chimney, />delta</);
  assert.match(chimney, />kılıçlar</);
  assert.doesNotMatch(chimney, /demiray/);

  const aerated = renderCard({ ...product, name: 'Gazbeton Tuğla', sku: 'DCM-020', brand: { name: 'Ytong', logo: null, isActive: true } });
  assert.match(aerated, /ytong/);
  assert.doesNotMatch(aerated, /delta tuğla|kılıç tuğla/);
});

test('renders requested brands on the catalog clinker brick', () => {
  const html = renderCard({
    ...product,
    name: 'Klinker Tuğla',
    sku: 'DCM-040',
    brand: { name: 'Existing brand', logo: null, isActive: true },
  });
  assert.match(html, /delta tuğla/);
  assert.match(html, /kılıç tuğla/);
  assert.doesNotMatch(html, /demiray|existing brand/i);
});

test('renders requested brands on clay asmolen without changing other asmolen types', () => {
  const clay = renderCard({ ...product, name: 'Toprak Asmolen', sku: 'DCM-060' });
  assert.match(clay, />delta</);
  assert.match(clay, />kılıçlar</);
  assert.doesNotMatch(clay, /demiray/);
  for (const [name, sku] of [['Bims Asmolen', 'DCM-070'], ['Köpük Asmolen', 'DCM-080']]) {
    const other = renderCard({ ...product, name, sku });
    assert.doesNotMatch(other, /delta tuğla|kılıç tuğla/);
  }
});

test('renders Delta and Kılıçlar on the pictured roof tiles', () => {
  for (const [name, sku] of [['Beton Kiremit', 'DCM-210'], ['Toprak Kiremit', 'DCM-220']]) {
    const html = renderCard({ ...product, name, sku, brand: { name: 'Demiray', logo: null, isActive: true } });
    assert.match(html, />delta</);
    assert.match(html, />kılıçlar</);
    assert.doesNotMatch(html, />demiray</);
  }
});

test('routes stocked catalog products to product details instead of adding them directly to cart', () => {
  const html = renderCard({ ...product, stockQuantity: 5, regularPrice: 10 });
  assert.match(html, /<a class="product-card-action" href="\/urun\/layout-validation-product">/);
  assert.match(html, /Ürün Detayı/);
  assert.doesNotMatch(html, /Sepete Ekle|Stokta Yok|Teklif İste/);
});

test('shows the standard price label with the estimate unit or the product unit', () => {
  for (const displayUnit of [null, 'KG', 'm²']) {
    const html = renderCard({
      ...product,
      regularPrice: 0,
      eurPriceEstimate: new Prisma.Decimal('0.57'),
      eurPriceEstimateMetadata: { displayUnit },
    });
    assert.ok(html.includes(`>Fiyat / ${displayUnit?.toLocaleLowerCase('tr-TR') ?? 'adet'}</span>`));
    assert.match(html, /data-estimate="true"/);
    assert.doesNotMatch(html, /Tahmini fiyat/);
  }
});

test('shows cable base price separately while stock remains unconfirmed', () => {
  const html = renderCard({ ...product, sku: 'İD-030', regularPrice: 1900, stockQuantity: 10 });
  assert.match(html, /Ana ürün fiyatı/);
  assert.match(html, /1\.900/);
  assert.match(html, /Stok teyit bekliyor/);
  assert.doesNotMatch(html, />Stokta</);
  const noPrice = renderCard({ ...product, sku: 'İD-030', regularPrice: 0, stockQuantity: 10 });
  assert.match(noPrice, /Fiyat sorunuz/);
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
