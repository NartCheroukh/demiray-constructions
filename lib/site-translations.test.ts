import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { hashTranslationSource } from './deepl';
import { prisma } from './prisma';
import { getSiteTranslationsWithVersion, getStoredTranslations, invalidateStoredTranslations } from './site-translations';

test('translation cache coalesces reads, validates hashes and invalidates after edits', async () => {
  let calls = 0;
  let value = 'first';
  const original = prisma.siteTranslation.findMany;
  prisma.siteTranslation.findMany = (async () => {
    calls += 1;
    const snapshot = value;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return [
      { source: 'source', value: snapshot, sourceHash: hashTranslationSource('source') },
      { source: 'stale', value: 'stale', sourceHash: 'invalid' },
    ];
  }) as typeof prisma.siteTranslation.findMany;
  try {
    invalidateStoredTranslations('de');
    const [first, second] = await Promise.all([getStoredTranslations('de'), getStoredTranslations('de')]);
    assert.deepEqual(first, { source: 'first' });
    assert.deepEqual(second, first);
    assert.equal(calls, 1);
    value = 'edited';
    assert.equal((await getStoredTranslations('de')).source, 'first');
    invalidateStoredTranslations('de');
    assert.equal((await getStoredTranslations('de')).source, 'edited');
    assert.equal(calls, 2);
    invalidateStoredTranslations('de');
    const pending = getStoredTranslations('de');
    value = 'newest';
    invalidateStoredTranslations('de');
    assert.equal((await pending).source, 'newest');
    assert.equal(calls, 4);
  } finally {
    prisma.siteTranslation.findMany = original;
    invalidateStoredTranslations('de');
    mock.restoreAll();
  }
});

test('a failed translation-cache read is not cached or left in flight', async () => {
  let calls = 0;
  const original = prisma.siteTranslation.findMany;
  prisma.siteTranslation.findMany = (async () => {
    calls += 1;
    if (calls === 1) throw new Error('database unavailable');
    return [{ source: 'source', value: 'translated', sourceHash: hashTranslationSource('source') }];
  }) as typeof prisma.siteTranslation.findMany;
  try {
    invalidateStoredTranslations('fr');
    await assert.rejects(getStoredTranslations('fr'), /database unavailable/);
    assert.deepEqual(await getStoredTranslations('fr'), { source: 'translated' });
    assert.equal(calls, 2);
  } finally {
    prisma.siteTranslation.findMany = original;
    invalidateStoredTranslations('fr');
  }
});

test('curated storefront translations beat old automatic values but preserve manual edits', async () => {
  const original = prisma.siteTranslation.findMany;
  prisma.siteTranslation.findMany = (async () => [
    { source: 'Çimento', value: 'Çimento', sourceHash: hashTranslationSource('Çimento'), isManual: false },
    { source: 'Seramik', value: 'Manual tile', sourceHash: hashTranslationSource('Seramik'), isManual: true },
  ]) as typeof prisma.siteTranslation.findMany;
  try {
    invalidateStoredTranslations('en');
    const values = await getStoredTranslations('en');
    assert.equal(values['Çimento'], undefined);
    assert.equal(values['Seramik'], 'Manual tile');
  } finally {
    prisma.siteTranslation.findMany = original;
    invalidateStoredTranslations('en');
  }
});

test('KM-090 uses the approved Arabic title instead of stale automatic text', async () => {
  const source = 'Çiroz sıkma aparatı';
  const original = prisma.siteTranslation.findMany;
  prisma.siteTranslation.findMany = (async () => [
    { source, value: 'old automatic text', sourceHash: hashTranslationSource(source), isManual: false },
  ]) as typeof prisma.siteTranslation.findMany;
  try {
    invalidateStoredTranslations('ar');
    const {values} = await getSiteTranslationsWithVersion('ar');
    assert.equal(values[source], 'أداة شدّ كلبسات القوالب الخرسانية');
  } finally {
    prisma.siteTranslation.findMany = original;
    invalidateStoredTranslations('ar');
  }
});
