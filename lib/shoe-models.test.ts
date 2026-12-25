import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shoeModels, shoeModel, shoeChoice, shoeGallery } from './shoe-models';
import {checkout} from './checkout';

const protections:Record<string,string[]>={
  'MAX FLEX - 05 AIR Mavi':['S1'], 'MAX FLEX - 05 AIR Gri':['S1'],
  'BX-01':['S1','S1P'],'BX-02':['S2','S3'],'BX-03':['S2','S3'],
  'BX-07':['S2','S3'],'BX-08 ARMOR':['S1','S1P'],
};
const variants=shoeModels.flatMap(m=>protections[m.name].flatMap(grade=>
  Array.from({length:13},(_,i)=>({name:m.name+' / '+grade+' / '+(36+i),sku:m.sku+'-'+grade+'-'+(36+i),stock:1000,price:65.64}))));
test('all Baymax options retain their shoe size, grade and price on the single product',()=>{
  assert.equal(variants.length,156);
  assert.equal(new Set(variants.map(v=>v.sku)).size,156);
  for(const v of variants){
    const [name,grade,size]=v.name.split(' / ');
    const model=shoeModel(v.sku)!;
    assert.equal(model.name,name);
    assert.equal(shoeChoice(variants,model.sku,size,grade),v);
    for(const other of shoeModels)assert.ok(shoeChoice(variants,other.sku,size,grade)?.name.endsWith(' / '+size));
  }
});
test('model galleries exclude unrelated products',()=>{
  const images=shoeModels.map(m=>({url:m.image})).concat({url:'/images/baymax/air-gri-yan.webp'});
  for(const model of shoeModels)assert.equal(shoeGallery(images,model.image).length,model.name.endsWith('Gri')?2:1);
});
test('same product can carry different model, protection and size selections through checkout',()=>{
  const product={id:'shoe',sku:'CG-050',name:'İş güvenliği ayakkabısı',unit:'çift',stockUnit:'çift',isActive:true,
    stockQuantity:1000,vatRate:20,_count:{variants:156},currencyCode:'EUR',pricingMode:'FIXED',regularPrice:65.64};
  const items=['BM-BX-08-ARMOR-S1P-48','BM-MAX-FLEX-05-AIR-MAVI-S1-42'].map(sku=>{
    const option=variants.find(v=>v.sku===sku)!;
    return {id:sku,product,quantity:1,unitSnapshot:'çift',variantId:sku,variant:{...option,id:sku,productId:product.id,isActive:true}};
  });
  const order=checkout({id:'cart',items});
  assert.equal(order?.total,131.28);
  assert.deepEqual(order?.items.map(i=>i.variantSnapshot),['BX-08 ARMOR / S1P / 48','MAX FLEX - 05 AIR Mavi / S1 / 42']);
});

test('CG-170 sizes sell separately at the same price and keep their numbers in the order',()=>{
  const product={id:'welder',sku:'CG-170',name:'Kaynakçı ayakkabısı',unit:'adet',stockUnit:null,isActive:true,
    stockQuantity:1000,vatRate:20,_count:{variants:13},currencyCode:'EUR',pricingMode:'FIXED',regularPrice:46.64};
  const items=Array.from({length:13},(_,i)=>{
    const name=String(36+i);
    const sku=product.sku+'-'+name;
    return {id:sku,product,quantity:1,unitSnapshot:'adet',variantId:sku,variant:{
      name,sku,id:sku,productId:product.id,stock:1000,price:46.64,isActive:true}};
  });
  for(const item of items) {
    const order=checkout({id:'cart',items:[item]});
    assert.equal(order?.total,46.64);
    assert.equal(order?.items[0].variantSnapshot,item.variant.name);
    assert.equal(order?.items[0].sku,item.variant.sku);
  }
  const order=checkout({id:'cart',items:[items[0],items[12]]});
  assert.equal(order?.total,93.28);
  assert.deepEqual(order?.items.map(i=>i.variantSnapshot),['36','48']);
  assert.equal(checkout({id:'cart',items:[{...items[0],variant:null,variantId:null}]}),null);
  items[0].variant.stock=0;
  assert.equal(checkout({id:'cart',items:[items[0]]}),null);
});
