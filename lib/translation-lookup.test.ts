import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTranslationLookup, isDescriptiveName } from './translation-lookup';
import { getBuiltinTranslations, supportedLocales } from './i18n';

test('case, unicode and whitespace differences do not hide translations', () => {
  const lookup=createTranslationLookup({'İş t-shirt':'Work T-shirt','Kare kutu profil':'Square hollow section','KARE KUTU PROFİL':'KARE KUTU PROFİL'});
  assert.equal(lookup('I\u0307ş t-shirt'),'Work T-shirt');
  assert.equal(lookup('  KARE  KUTU PROFİL  '),'Square hollow section');
  assert.equal(lookup('KARE KUTU PROFİL'),'Square hollow section');
  assert.equal(lookup('HEA'),undefined);
  assert.equal(isDescriptiveName('25 kg Kireç'),true);
  assert.equal(isDescriptiveName('HEA-120'),false);
});

test('audited catalog and interface labels exist in each storefront dictionary',()=>{
  const sources=['İş t-shirt','Alafranga tuvalet','Kare kutu profil','Seramik yapıştırıcı','Beyaz alçıpan levha','Kireç','İş pantolonu','Tahmini fiyat','Fiyat ve stok talebiniz üzerine teyit edilir.','Fiyat ve stok teyidi','Bazı ürünlerin fiyatı ve stoğu teyit edilecek. Sepetinizin tamamı için teklif isteyebilirsiniz.','Fiyatı onaylı ürünler','Fiyat bilgisi değişti. Lütfen sayfayı yenileyin.','Demiraytedarik.com ana sayfa','metreküp'];
  for(const {code} of supportedLocales){
    if(code==='tr') continue;
    const lookup=createTranslationLookup(getBuiltinTranslations(code));
    for(const source of sources) {
      const localized=lookup(source);
      assert.ok(localized && localized!==source,code+': '+source);
    }
  }
});
