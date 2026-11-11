import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { prisma } from './prisma';
import { POST } from '../app/api/translations/categories/route';

test('navigation category translation uses only requested visible categories and the shared budget', async () => {
  const records = new Map();
  const locks = new Map();
  let budgetReservations = 0;
  let translatedSources = 0;
  let spent = 0;
  const delegates = [prisma.category, prisma.siteLocale, prisma.siteTranslation, prisma.translationLock];
  const originals = delegates.map((delegate) => ({ ...delegate }));
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env.DEEPL_API_KEY;
  const originalApiUrl = process.env.DEEPL_API_URL;

  prisma.category.findMany = async ({ where }) => {
    assert.deepEqual(where.slug.in, ['steel', 'unlisted', 'mimari-tasarim']);
    assert.equal(where.isActive, true);
    assert.equal(where.showInNavigation, true);
    return [{ slug: 'steel', name: 'Çelik' }];
  };
  prisma.siteLocale.findUnique = async () => ({ isActive: true });
  prisma.siteTranslation.findUnique = async ({ where }) => (
    records.get(`${where.source_locale.locale}:${where.source_locale.source}`) ?? null
  );
  prisma.siteTranslation.create = async ({ data }) => {
    const record = { id: data.source, ...data };
    records.set(`${data.locale}:${data.source}`, record);
    return record;
  };
  prisma.translationLock.create = async ({ data }) => {
    if (locks.has(data.key)) throw Object.assign(new Error('duplicate'), { code: 'P2002' });
    locks.set(data.key, data);
    return data;
  };
  prisma.translationLock.findUnique = async ({ where }) => locks.get(where.key) ?? null;
  prisma.translationLock.deleteMany = async ({ where }) => {
    if (locks.get(where.key)?.owner === where.owner) locks.delete(where.key);
    return { count: 1 };
  };
  mock.method(prisma, '$queryRaw', async (_query, _id, key, _initial, characters, checkedCharacters, limit) => {
    assert.match(key, /^deepl-product-budget:\d{4}-\d{2}-\d{2}$/);
    assert.equal(characters, checkedCharacters);
    assert.equal(limit, 10_000);
    if (spent + characters > limit) return [];
    spent += characters;
    budgetReservations += 1;
    return [{ value: String(budgetReservations) }];
  });
  process.env.DEEPL_API_KEY = 'test-key';
  process.env.DEEPL_API_URL = 'https://api-free.deepl.com/v2';
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/v3/languages?resource=translate_text')) {
      return Response.json(['en-US', 'ar', 'de', 'fr', 'ro', 'bs', 'hr', 'sr'].map((lang) => ({ lang, usable_as_target: true })));
    }
    const request = JSON.parse(String(init?.body));
    translatedSources += request.text.length;
    return Response.json({ translations: request.text.map((text) => ({ text: `${request.target_lang} ${text}` })) });
  };

  try {
    const request = (locale = 'en') => new Request('http://localhost/api/translations/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slugs: ['steel', 'unlisted', 'mimari-tasarim'], locale }),
    });
    const response = await POST(request());
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(result.translations, {
      'Çelik': 'EN-US Çelik',
      'Mimari Tasarım': 'EN-US Mimari Tasarım',
    });
    assert.equal(result.incomplete, true);
    assert.deepEqual(result.missingSlugs, ['unlisted']);
    assert.equal(translatedSources, 2);
    assert.equal(budgetReservations, 2);
    const cached = await (await POST(request())).json();
    assert.deepEqual(cached.translations, result.translations);
    assert.equal(translatedSources, 2);
    assert.equal(budgetReservations, 2);
    records.delete('en:Çelik');
    spent = 9_999;
    const limited = await (await POST(request())).json();
    assert.equal(limited.incomplete, true);
    assert.deepEqual(limited.missingSlugs, ['unlisted', 'steel']);
    assert.equal(limited.translations['Çelik'], undefined);
    assert.equal(limited.translations['Mimari Tasarım'], 'EN-US Mimari Tasarım');
    assert.equal(translatedSources, 2);
    assert.equal(spent, 9_999);
    spent = 0;
    for (const [locale, target] of [['ar', 'AR'], ['de', 'DE'], ['fr', 'FR'], ['ro', 'RO'], ['bs', 'BS'], ['hr', 'HR'], ['sr', 'SR']]) {
      const localized = await (await POST(request(locale))).json();
      assert.equal(localized.translations['Çelik'], `${target} Çelik`);
      assert.equal(localized.translations['Mimari Tasarım'], `${target} Mimari Tasarım`);
      const count = translatedSources;
      assert.deepEqual((await (await POST(request(locale))).json()).translations, localized.translations);
      assert.equal(translatedSources, count);
    }
  } finally {
    mock.restoreAll();
    delegates.forEach((delegate, index) => Object.assign(delegate, originals[index]));
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.DEEPL_API_KEY;
    else process.env.DEEPL_API_KEY = originalApiKey;
    if (originalApiUrl === undefined) delete process.env.DEEPL_API_URL;
    else process.env.DEEPL_API_URL = originalApiUrl;
  }
});
