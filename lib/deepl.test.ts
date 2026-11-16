import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  countTranslationCharacters,
  getDeepLRequestCharacters,
  hashTranslationSource,
  translateWithDeepL,
} from './deepl';
import { builtinTranslationSources, getBuiltinTranslations, getLocaleDirection, isLocale, supportedLocales } from './i18n';

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.DEEPL_API_KEY;
const originalApiUrl = process.env.DEEPL_API_URL;
let calls = 0;

test('translation source hashing and character counts are stable', () => {
  assert.equal(hashTranslationSource('Türkçe'), hashTranslationSource('Türkçe'));
  assert.notEqual(hashTranslationSource('Ürün'), hashTranslationSource('ürün'));
  assert.equal(countTranslationCharacters('A😀'), 2);
});

test('storefront locale configuration preserves its active language scope and RTL', () => {
  assert.deepEqual(supportedLocales.map(({ code }) => code), ['tr', 'en', 'ar', 'bs', 'hr', 'sr', 'ro', 'de', 'fr']);
  assert.equal(isLocale('es'), false);
  assert.equal(isLocale('it'), false);
  assert.equal(getLocaleDirection('ar'), 'rtl');
  assert.equal(getLocaleDirection('tr'), 'ltr');
});

test('all supported dictionaries cover every builtin source and retain placeholders', () => {
  for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
    const translations = getBuiltinTranslations(code);
    for (const source of builtinTranslationSources) {
      assert.ok(translations[source]?.trim(), `${code} is missing: ${source}`);
      const placeholders = (value: string) => [...value.matchAll(/\{\w+\}/g)].map(([token]) => token).sort();
      assert.deepEqual(placeholders(translations[source]), placeholders(source), `${code}: ${source}`);
    }
  }
});

test('authentication page JSX text has translations in every storefront language', () => {
  const files = [
    'app/kayit/page.tsx',
    'components/store/customer-registration-form.tsx',
    'app/sifremi-unuttum/page.tsx',
    'components/store/password-reset-request-form.tsx',
  ];
  for (const file of files) {
    const root = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) {
        const source = node.text.trim().replace(/\s+/g, ' ');
        if (/\p{L}/u.test(source)) {
          for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
            assert.ok(getBuiltinTranslations(code)[source]?.trim(), `${file}: ${code} is missing ${source}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(root);
  }
});

test('storefront translations cover product, favorites, cart, and project UI', () => {
  const arabic = getBuiltinTranslations('ar');
  assert.equal(arabic['Favorilerime Ekle'], 'أضف إلى المفضلة');
  assert.equal(arabic.Fiyat, 'السعر');
  assert.equal(arabic.Açıklama, 'الوصف');
  assert.equal(arabic['Sepete Git'], 'انتقل إلى السلة');
  assert.equal(arabic['Proje Talebi Gönder'], 'إرسال طلب المشروع');
});

test('homepage copy is translated in every supported non-Turkish locale', () => {
  const homepageSources = [
    'Türkiye genelinde hızlı teslimat · kaliteli inşaat malzemeleri',
    'Türkiye geneline sevkiyat',
    'Uzman ekibimiz yanınızda',
    'Güncel katalog bilgileri',
    'Hizmet avantajları',
    'Gelin...',
    'İnşaat sürecini baştan sona birlikte yürütelim.',
    'İhtiyacınız olan tüm malzemeleri uygun fiyatlarla, şeffaf, hızlı ve güvenilir bir şekilde birlikte tedarik edelim ve istediğiniz yere ulaştıralım.',
    'İhtiyacınız olan tüm imalat ustalarını sizin adınıza organize edelim ve sizlerle buluşturalım.',
    'Gelin... İnşaat sürecini baştan sona beraber yürütelim.',
    'Gelin... İhtiyacınız olan tüm malzemeleri uygun fiyata, şeffaf, hızlı ve güven içerisinde birlikte tedarik edelim ve yerine ulaştıralım.',
    'Gelin... İhtiyacınız olan imalat ustalarını sizin adınıza organize edip sizlere ulaştıralım.',
    'Ürün, fiyat ve teslimat hakkında sorularınız için bize ulaşın. En kısa sürede dönüş yapalım.',
    'İnşaat malzemeleri, hırdavat ve çelik profiller için premium tedarik noktanız.',
    'Tüm hakları saklıdır.',
  ];

  for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
    const translations = getBuiltinTranslations(code);
    for (const source of homepageSources) {
      assert.ok(translations[source] && translations[source] !== source, `${code} is missing: ${source}`);
    }
  }
});

test('project navigation categories are translated in all supported non-Turkish locales', () => {
  const sources = ['Proje Yönetimi', 'Mimari Tasarım', 'İç Mimari Tasarım'];
  for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
    const translations = getBuiltinTranslations(code);
    for (const source of sources) {
      assert.ok(translations[source] && translations[source] !== source, `${code} is missing: ${source}`);
    }
  }
});

test('project-page default headings also translate when stored in uppercase', () => {
  for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
    const translations = getBuiltinTranslations(code);
    for (const source of ['Daire içi isteklerinizi belirtin', 'Arsa bilgilerini ve imar durumunu gönderin', 'Tüm Projeleri Çizelim']) {
      assert.equal(translations[source.toLocaleUpperCase('tr')], translations[source]);
    }
  }
});

test('customer account labels and order statuses cover every non-Turkish locale', () => {
  const sources = [
    'BEKLIYOR',
    'ODEME_BEKLENIYOR',
    'ODENDI',
    'HAZIRLANIYOR',
    'KARGOYA_VERILDI',
    'TESLIM_EDILDI',
    'IPTAL',
    'IADE',
    'YENI',
    'INCELENIYOR',
    'TEKLIF_GONDERILDI',
    'ONAYLANDI',
    'REDDEDILDI',
    'TAMAMLANDI',
    'PDF indir',
    'Genel Toplam',
    'Teslimat Adresi',
    'Fatura Adresi',
  ];

  for (const { code } of supportedLocales.filter(({ code }) => code !== 'tr')) {
    const translations = getBuiltinTranslations(code);
    for (const source of sources) {
      assert.ok(translations[source] && translations[source] !== source, `${code} is missing: ${source}`);
    }
  }
});

test('unsupported Spanish and Italian translations fail before making any API request', async () => {
  process.env.DEEPL_API_KEY = 'test-key';
  process.env.DEEPL_API_URL = 'https://api-free.deepl.com/v2';
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return Response.json([]);
  };

  await assert.rejects(translateWithDeepL('test source', 'es'));
  await assert.rejects(translateWithDeepL('test source', 'it'));
  assert.equal(requests, 0);
});

test('DeepL translation preserves SKU values and checks target support before translating', async () => {
  process.env.DEEPL_API_KEY = 'test-key';
  process.env.DEEPL_API_URL = 'https://api-free.deepl.com/v2';
  globalThis.fetch = async (input, init) => {
    calls += 1;
    const url = String(input);
    if (url.endsWith('/v3/languages?resource=translate_text')) {
      return Response.json([
        ...['en-US', 'ar', 'de', 'fr', 'ro', 'bs', 'hr'].map((lang) => ({ lang, usable_as_target: true })),
        { lang: 'sr', usable_as_target: false },
      ]);
    }
    assert.equal(url.endsWith('/translate'), true);
    const request = JSON.parse(String(init?.body)) as { text: string[]; target_lang: string; ignore_tags: string[] };
    assert.equal(request.target_lang, 'EN-US');
    assert.deepEqual(request.ignore_tags, ['x']);
    assert.match(request.text[0], /<x id="0">SKU-123<\/x>/);
    return Response.json({
      translations: [{ text: 'Wood panel <x id="0">SKU-123</x>' }],
    });
  };

  const result = await translateWithDeepL('Ahşap panel SKU-123', 'en');
  assert.equal(result.value, 'Wood panel SKU-123');
  assert.equal(calls, 2);
});

test('all supported locale codes use the v3 target list and unsupported targets are rejected', async () => {
  const targets: string[] = [];
  globalThis.fetch = async (input, init) => {
    assert.ok(String(input).endsWith('/v2/translate'));
    const request = JSON.parse(String(init?.body)) as { target_lang: string };
    targets.push(request.target_lang);
    return Response.json({ translations: [{ text: 'translated' }] });
  };
  for (const locale of ['ar', 'de', 'fr', 'ro', 'bs', 'hr']) {
    await translateWithDeepL('Kaynak', locale);
  }
  assert.deepEqual(targets, ['AR', 'DE', 'FR', 'RO', 'BS', 'HR']);
  await assert.rejects(translateWithDeepL('Kaynak', 'sr'), /desteklemiyor/);
});

test('simultaneous texts use one DeepL request and preserve each text independently', async () => {
  let requests = 0;
  globalThis.fetch = async (input, init) => {
    assert.ok(String(input).endsWith('/v2/translate'));
    requests += 1;
    const body = JSON.parse(String(init?.body)) as { text: string[]; context: string };
    assert.equal(body.text.length, 3);
    assert.match(body.context, /inşaat/);
    return Response.json({ translations: body.text.map((text) => ({ text: `translated ${text}` })) });
  };
  const results = await Promise.all([
    translateWithDeepL('Panel SKU-123', 'de'),
    translateWithDeepL('Profil 25 mm', 'de'),
    translateWithDeepL('İş güvenliği', 'de'),
  ]);
  assert.equal(requests, 1);
  assert.deepEqual(results.map((result) => result.value), [
    'translated Panel SKU-123', 'translated Profil 25 mm', 'translated İş güvenliği',
  ]);
});

test('budget reservation includes XML markup and protects repeated technical terms', async () => {
  const source = 'Brand SKU-123 Brand SKU-123';
  let submitted = '';
  globalThis.fetch = async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as { text: string[] };
    submitted = request.text[0];
    return Response.json({ translations: [{ text: submitted }] });
  };
  const result = await translateWithDeepL(source, 'en', ['Brand']);
  assert.equal((submitted.match(/<x id=/g) ?? []).length, 4);
  assert.equal(result.value, source);
  assert.equal(getDeepLRequestCharacters(source, ['Brand']), Array.from(submitted).length);
  assert.ok(getDeepLRequestCharacters(source, ['Brand']) > countTranslationCharacters(source));
});

test('translation rejects missing protected terms', async () => {
  globalThis.fetch = async () => Response.json({ translations: [{ text: 'Translated text' }] });
  await assert.rejects(translateWithDeepL('Brand SKU-123', 'en', ['Brand']), /korunan teknik değerler/);
});

after(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.DEEPL_API_KEY;
  else process.env.DEEPL_API_KEY = originalApiKey;
  if (originalApiUrl === undefined) delete process.env.DEEPL_API_URL;
  else process.env.DEEPL_API_URL = originalApiUrl;
});
