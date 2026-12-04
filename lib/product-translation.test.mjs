import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import { createHash } from 'node:crypto';
import { prisma } from './prisma';
import { POST } from '../app/api/translations/product/route';

test('product translation uses only product fields, protects manual cache and respects the daily budget', async () => {
  const records = new Map();
  const locks = new Map();
  let spent = 0;
  let translations = 0;
  let allowBudget = true;
  const hash = (source) => createHash('sha256').update(source).digest('hex');
  records.set('en:Kategori', {
    id: 'manual', value: 'Manual category', sourceHash: hash('Kategori'), isManual: true,
  });
  const delegates = [prisma.product, prisma.siteLocale, prisma.siteTranslation, prisma.translationLock];
  const originals = delegates.map((delegate) => ({ ...delegate }));
  prisma.product.findFirst = async () => ({
    name: 'Ürün', description: 'Açıklama', shortDescription: null, customsShippingNote: null,
    sku: 'SKU-123', brand: { name: 'Brand' }, category: { name: 'Kategori' }, attributes: [],
    variantType: null, variants: [],
  });
  prisma.siteLocale.findUnique = async () => ({ isActive: true });
  prisma.siteTranslation.findUnique = async ({ where }) => (
    records.get(`${where.source_locale.locale}:${where.source_locale.source}`) ?? null
  );
  prisma.siteTranslation.findMany = async ({ where }) => where.source.in.flatMap((source) => {
    const record = records.get(`${where.locale}:${source}`);
    return record ? [{ source, value: record.value, sourceHash: record.sourceHash, isManual: Boolean(record.isManual), provider: record.provider ?? 'MANUAL' }] : [];
  });
  prisma.siteTranslation.create = async ({ data }) => {
    const record = { id: data.source, ...data };
    records.set(`${data.locale}:${data.source}`, record);
    return record;
  };
  prisma.siteTranslation.updateMany = async ({ where, data }) => {
    const record = [...records.values()].find((item) => item.id === where.id && item.isManual === where.isManual);
    if (!record) return { count: 0 };
    Object.assign(record, data);
    return { count: 1 };
  };
  prisma.translationLock.create = async ({ data }) => {
    if (locks.has(data.key)) throw Object.assign(new Error('duplicate'), { code: 'P2002' });
    locks.set(data.key, data);
    return data;
  };
  prisma.translationLock.deleteMany = async ({ where }) => {
    if (locks.get(where.key)?.owner === where.owner) locks.delete(where.key);
    return { count: 1 };
  };
  prisma.translationLock.findUnique = async ({ where }) => locks.get(where.key) ?? null;
  mock.method(prisma, '$queryRaw', async (query, id, key, initial, characters, checkCharacters, limit) => {
    if (!allowBudget || spent + characters > limit) return [];
    spent += characters;
    return [{ value: String(spent) }];
  });
  process.env.DEEPL_API_KEY = 'test-key';
  process.env.DEEPL_API_URL = 'https://api-free.deepl.com/v2';
  mock.method(globalThis, 'fetch', async (input, init) => {
    if (String(input).endsWith('/v3/languages?resource=translate_text')) {
      return Response.json([{ lang: 'en-US', usable_as_target: true }, { lang: 'bs', usable_as_target: false }]);
    }
    assert.ok(String(input).endsWith('/translate'));
    const request = JSON.parse(String(init?.body));
    return Response.json({ translations: request.text.map(() => ({ text: `translated-${++translations}` })) });
  });
  const request = (locale = 'en') => new Request('http://localhost/api/translations/product', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'single-product', locale }),
  });
  try {
    const first = await (await POST(request())).json();
    assert.equal(first.translations['Ürün'], 'translated-1');
    assert.equal(first.translations['Açıklama'], 'translated-2');
    assert.equal(first.translations.Kategori, 'Manual category');
    assert.equal(translations, 2);
    const initialSpend = spent;
    const second = await (await POST(request())).json();
    assert.deepEqual(second.translations, first.translations);
    assert.equal(translations, 2);
    assert.equal(spent, initialSpend);
    const manual = await (await POST(request('bs'))).json();
    assert.deepEqual(manual.translations, {});
    assert.equal(translations, 2);
    records.delete('en:Ürün');
    allowBudget = false;
    const limited = await (await POST(request())).json();
    assert.equal(limited.incomplete, true);
    assert.equal(limited.translations['Ürün'], undefined);
    assert.equal(translations, 2);
    allowBudget = true;
    const [concurrentA, concurrentB] = await Promise.all([POST(request()), POST(request())]);
    const concurrentResults = await Promise.all([concurrentA.json(), concurrentB.json()]);
    assert.equal(concurrentResults[0].translations['Ürün'], 'translated-3');
    assert.equal(concurrentResults[1].translations['Ürün'], 'translated-3');
    assert.equal(translations, 3);
    prisma.product.findFirst = async () => ({
      name: 'Şantiye konteyner', sku: 'Şantiye konteyner', description: null, shortDescription: null,
      customsShippingNote: null, brand: null, category: null, attributes: [], variantType: null, variants: [],
    });
    records.set('en:Şantiye konteyner', {
      id: 'name-sku', value: 'Şantiye konteyner', sourceHash: hash('Şantiye konteyner'),
      isManual: false, provider: 'DEEPL',
    });
    const nameRetry = await (await POST(request())).json();
    assert.equal(nameRetry.translations['Şantiye konteyner'], 'translated-4');
    assert.equal(records.get('en:Şantiye konteyner').provider, 'DEEPL_PRODUCT_NAME');
    const nameCached = await (await POST(request())).json();
    assert.equal(nameCached.translations['Şantiye konteyner'], 'translated-4');
    assert.equal(translations, 4);
    prisma.product.findFirst = async () => ({
      name: 'Şantiye konteyner', sku: 'SKU-123', description: null, shortDescription: null,
      customsShippingNote: null, brand: null, category: null, attributes: [],
      variantType: 'Kaplama türü', variants: [
        { name: 'Kırmızı', sku: 'RED-1' },
        { name: '20 mm', sku: 'SIZE-20' },
        { name: 'CODE', sku: 'CODE' },
      ],
    });
    records.set('en:Kırmızı', { id: 'manual-variant', value: 'Manual red', sourceHash: hash('Kırmızı'), isManual: true });
    const variants = await (await POST(request())).json();
    assert.equal(variants.translations['Kaplama türü'], 'translated-5');
    assert.equal(variants.translations['Kırmızı'], 'Manual red');
    assert.equal(variants.translations['20 mm'], undefined);
    assert.equal(variants.translations.CODE, undefined);
    assert.equal(translations, 5);
    await POST(request());
    assert.equal(translations, 5);
  } finally {
    mock.restoreAll();
    delegates.forEach((delegate, index) => Object.assign(delegate, originals[index]));
    delete process.env.DEEPL_API_KEY;
    delete process.env.DEEPL_API_URL;
  }
});
