import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { hashTranslationSource } from './deepl';
import { prisma } from './prisma';
import { getStoredTranslations, invalidateStoredTranslations } from './site-translations';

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
