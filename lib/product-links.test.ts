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
