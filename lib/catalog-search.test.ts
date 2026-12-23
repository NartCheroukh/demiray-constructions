import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeSearch,rankCatalog} from './catalog-search';
const docs=[
 {id:'1',name:'Çimento',sku:'DEMIRAY-CIMENTO',fields:['25 kg'],aliases:['Cement','أسمنت','Zement','Цемент']},
 {id:'2',name:'Seramik yapıştırıcı',sku:'ZK-020',fields:['25 kg','Demiray'],aliases:['Ceramic adhesive','Carrelage colle']},
 {id:'3',name:'Çelik demir',sku:'CA-010',fields:['8 mm','Ereğli'],aliases:['Steel rebar']},
];
test('normalization handles Turkish, Arabic and dimensions',()=>{
 assert.equal(normalizeSearch('ÇELİK 8 mm'),'celik 8mm');
 assert.equal(normalizeSearch('أَسْمَنْت'),'اسمنت');
});
test('typos, transpositions, translated names, SKU and dimensions',()=>{
 for(const q of ['cmento','çimneto','cement','Zement','أسمنت','Цемент','DEMIRAY-CIMENTO']) assert.equal(rankCatalog(q,docs)[0]?.id,'1',q);
 for(const q of ['seramk yapstrici','fayans yapıştırıcı','ceramic adhesive','Carrelage colle','ZK-020']) assert.equal(rankCatalog(q,docs)[0]?.id,'2',q);
 assert.equal(rankCatalog('8mm celik',docs)[0]?.id,'3');
 assert.equal(rankCatalog('10mm celik',docs).length,0);
 assert.equal(rankCatalog('unrelated',docs).length,0);
});
