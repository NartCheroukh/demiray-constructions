import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getBuiltinTranslations,supportedLocales} from './i18n';
import {storefrontExtraSources} from './storefront-extra-sources';
test('audited customer-facing static strings have translations in the eight non-Turkish dictionaries',()=>{
  for(const {code} of supportedLocales){
    if(code==='tr')continue;
    const map=getBuiltinTranslations(code);
    for(const source of storefrontExtraSources)assert.ok(map[source]?.trim(),code+': '+source);
  }
});
