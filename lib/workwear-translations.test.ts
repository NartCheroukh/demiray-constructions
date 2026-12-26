import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getBuiltinTranslations, supportedLocales } from './i18n';
import { createTranslationLookup } from './translation-lookup';
import { shoeModels } from './shoe-models';
import { vestDescription, vestModels, vestUses, workwear } from './workwear';
import { getWorkwearTranslations, workwearDescriptions } from './workwear-translations';

const titles = ['Kaynakçı elbisesi', 'Reflektörlü iş yeleği', 'Refrektörlü İş montu', 'İş pantolonu',
  'Kimyasal koruyucu tulum', 'İş güvenliği ayakkabısı', 'Kaynakci ayakkabısı'];
const labels = ['Birden fazla beden seçebilir, her bedenin adedini ayrı ayrı ayarlayabilirsiniz.',
  'Fileli', 'Filesiz', 'Renk', 'Seri sayısı', 'Bedenler', 'Koruma sınıfı',
  'Numara', 'çift', '1 çift', '10 çift', 'Model / Koruma sınıfı / Numara',
  'Renk ve seri sayısını düzenle', 'Model, renk ve bedenleri düzenle',
  'Kalan miktar', 'Çelik Burun + Çelik Ara Taban', 'Kompozit Burun', 'Çelik Burun'];

test('all six catalog entries, descriptions and purchase controls have localized copy', () => {
  assert.deepEqual(getWorkwearTranslations('tr'), {});
  for (const { code } of supportedLocales) {
    if (code === 'tr') continue;
    const lookup = createTranslationLookup(getBuiltinTranslations(code));
    for (const key of [...titles, ...labels, ...Object.values(workwearDescriptions), vestDescription, vestUses,
      ...vestModels.flatMap(model => [model.description, ...model.features])]) {
      const translated = lookup(key);
      assert.ok(translated?.trim() && translated !== key, code + ' ' + key);
    }
    const entries = Object.entries(getWorkwearTranslations(code));
    for (const [key, value] of entries) {
      assert.ok(value.trim() && !value.includes('undefined'), key);
      assert.equal(lookup(key), value);
    }
    const shoeCopy = entries.find(([source]) => source.startsWith('MAX FLEX - 05 AIR Mavi ve Gri'))?.[1];
    for (const term of ['MAX FLEX - 05 AIR', 'BX-01', 'BX-02', 'BX-03', 'BX-07', 'BX-08 ARMOR', 'S1P', 'S3', '10']) {
      assert.ok(shoeCopy?.includes(term), code + ' ' + term);
    }
    assert.ok(entries.some(([key, value]) => key.startsWith('Model, renk ve bedenleri karıştırabilirsiniz.') && value.includes('12')));
    assert.ok(entries.some(([key]) => key.startsWith('Kapüşonlu reflektörlü iş montunun')));
    assert.ok(entries.some(([key]) => key.startsWith('Reflektör Şeritli Gabardin İş Pantolonu')));
  }
});

test('localized variants keep sizes, identifiers and protection classes in all nine locales', () => {
  const sizes = Array.from({length:13}, (_, i) => String(36 + i));
  for (const { code } of supportedLocales) {
    const lookup = createTranslationLookup(getBuiltinTranslations(code));
    const t = (value:string) => lookup(value) ?? value;
    const variants = new Set<string>();
    for (const [sku, rule] of Object.entries(workwear)) {
      for (const size of rule.sizes) {
        assert.equal(t(size), size.split(' / ').map(t).join(' / '));
        variants.add(sku + ' ' + t(size));
      }
    }
    for (const { name } of shoeModels) {
      const air = name.startsWith('MAX FLEX');
      const grades = air ? ['S1'] : ['BX-01', 'BX-08 ARMOR'].includes(name) ? ['S1','S1P'] : ['S2','S3'];
      const title = air ? 'MAX FLEX - 05 AIR ' + t(name.split(' ').at(-1)!) : name;
      assert.equal(t(name), title);
      for (const grade of grades) for (const size of sizes) {
        const suffix = ' / ' + grade + ' / ' + size;
        assert.equal(t(name + suffix), title + suffix);
        variants.add('CG-050 ' + t(name + suffix));
      }
    }
    for (const size of sizes) {
      assert.equal(t(size), size);
      variants.add('CG-170 ' + t(size));
    }
    assert.equal(variants.size, 237);
  }
});
