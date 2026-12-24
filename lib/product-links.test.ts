import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeSlugSegment } from './categories';
import { getProductHref } from './product-links';

test('product slugs round-trip as a single URL segment', () => {
  for (const slug of ['3 Boyutlu lazer', 'Emniyet halatı ve karabina', 'özel/#%? ürün']) {
    const href = getProductHref(slug);
    assert.equal(href.slice('/urun/'.length).includes('/'), false);
    assert.equal(decodeSlugSegment(href.slice('/urun/'.length)), slug);
  }
});

import { getCategoryHref, findCategoryPathByNormalizedSlugs } from './categories';
import { slugify } from './utils';

test('legacy anchor category round trips to a canonical path', () => {
  const node = { id: '1', name: 'Ankraj', slug: 'Çelik ankraj & bağlantı elemanları', sortOrder: 1, parentId: null, showInNavigation: true, children: [] };
  const href = getCategoryHref([node]);
  assert.equal(href, '/kategori/celik-ankraj-baglanti-elemanlari');
  assert.deepEqual(findCategoryPathByNormalizedSlugs([node], [href.slice(10)], slugify), [node]);
});
