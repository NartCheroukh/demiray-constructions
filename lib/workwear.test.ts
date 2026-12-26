import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sizeCounts,sizeRule,validSizes,vestOptions,vestGroups} from './workwear';
import {cartQuote} from './cart-quote';
import {checkout} from './checkout';

function make(sku:string,counts:number[]) {
  const sizes=sizeRule(sku)!.sizes;
  const product={id:sku,name:sku,sku,unit:'adet',stockUnit:null,isActive:true,stockQuantity:1000,vatRate:20,
    _count:{variants:sizes.length},currencyCode:'EUR',pricingMode:'FIXED',regularPrice:sku==='CG-160'?77.73:sku==='CG-040'?31.09:sku==='CG-010'?3.45:sku==='CG-020'?41.45:24.18};
  return {id:'cart',items:counts.flatMap((quantity,i)=>quantity?[{id:sku+i,product,quantity,unitSnapshot:'adet',variantId:sku+i,
    variant:{productId:sku,id:sku+i,sku:sku+'-'+sizes[i],name:sizes[i],stock:1000,isActive:true,price:99}}]:[])};
}
test('vest uses one product price, at least twelve combined, with exact size breakdown',()=>{
  const vest=make('CG-010',[2,3,0,0,0,7]);
  assert.equal(checkout(vest)?.total,41.4);
  assert.deepEqual(checkout(vest)?.items.map(i=>[i.variantSnapshot,i.quantity]),[['Filesiz / Yeşil / S',2],['Filesiz / Yeşil / M',3],['Filesiz / Yeşil / XXXL',7]]);
  assert.ok(checkout(make('CG-010',[12])));
  assert.ok(cartQuote(vest)?.lines.at(-1)?.includes('XXXL'));
  assert.equal(checkout(make('CG-010',[11])),null);
  assert.equal(cartQuote(make('CG-010',[6,5])),null);
  assert.equal(checkout(make('CG-010',[999,2])),null);
  assert.equal(checkout(make('CG-010',[12,-1,1])),null);
  assert.equal(validSizes('CG-010',[1,1,1,1,1,1.5]),false);
  vest.items[0].variant.name='XXS';
  assert.equal(checkout(vest),null);
});
test('all 24 vest configurations share the price and minimum, preserve identifiers and reject outdated sizes',()=>{
  assert.equal(vestOptions.length,24);
  assert.equal(new Set(vestOptions).size,24);
  for (const group of vestGroups) assert.deepEqual(group.sizes,['S','M','L','XL','XXL','XXXL']);
  const counts:number[]=vestOptions.map((_,i)=>[0,7,14,23].includes(i)?3:0);
  const mixed=make('CG-010',counts);
  const order=checkout(mixed);
  assert.equal(order?.total,41.40);
  assert.deepEqual(order?.items.map(row=>row.variantSnapshot),[
    'Filesiz / Yeşil / S','Filesiz / Turuncu / M','Fileli / Yeşil / L','Fileli / Turuncu / XXXL'
  ]);
  assert.ok(order?.items.every(row=>row.price===3.45 && row.quantity===3));
  assert.ok(cartQuote(mixed)?.lines[3].includes('Fileli / Turuncu / XXXL'));
  counts[0]=2;
  assert.equal(checkout(make('CG-010',counts)),null);
  counts[0]=3;
  assert.equal(validSizes('CG-010',[12,0,0,0,0,0]),false);
  assert.equal(validSizes('CG-010',[...counts,1]),false);
  const old=make('CG-010',[12]);
  old.items[0].variant.name='S';
  assert.equal(checkout(old),null);
  const one=make('CG-010',[12]);
  one.items[0].variant.stock=11;
  assert.equal(checkout(one),null);
});
const upper=['S','M','L','XL','XXL','XXXL'];
for (const [sku,colors,labels,cents] of [
  ['CG-020',['Yeşil','Turuncu'],upper,4145],
  ['CG-030',['Lacivert','Gri'],['32','34','36','38','40','42','44'],2418],
  ['CG-040',['Sarı','Turuncu'],upper,3109],
  ['CG-160',[],upper,7773],
] as const) {
  test(sku+' accepts each individual size, mixed quantities and existing complete sets',()=>{
    const names=colors.length ? colors.flatMap(color=>labels.map(label=>color+' / '+label)) : [...labels];
    assert.deepEqual(sizeRule(sku)?.sizes,names);
    const n=labels.length;
    for (const [i,name] of names.entries()) {
      const single=checkout(make(sku,names.map((_,j)=>Number(i===j))));
      assert.equal(single?.total,cents/100);
      assert.equal(single?.items[0].variantSnapshot,name);
    }
    const counts=names.map((_,i)=>Number(i===0 || i===3));
    const cart=make(sku,counts);
    assert.equal(checkout(cart)?.total,2*cents/100);
    assert.deepEqual(sizeCounts(sku,cart.items),counts);
    counts[counts.length-1]=3;
    const mixed=make(sku,counts);
    const order=checkout(mixed);
    assert.equal(order?.total,5*cents/100);
    assert.deepEqual(order?.items.map(row=>[row.variantSnapshot,row.quantity]),[
      [names[0],1],[names[3],1],[names.at(-1),3],
    ]);
    assert.ok(cartQuote(mixed)?.lines[2].includes(names.at(-1)!));
    assert.equal(checkout(make(sku,names.map((_,i)=>Number(i<n))))?.total,n*cents/100);
    mixed.items[2].variant.stock=2;
    assert.equal(checkout(mixed),null);
    cart.items[0].variant.name='unknown';
    assert.equal(checkout(cart),null);
    assert.equal(cartQuote(cart),null);
  });

  test(sku+' enforces stock and quantity limits across variants',()=>{
    const zero=sizeRule(sku)!.sizes.map(()=>0);
    assert.equal(validSizes(sku,zero),false);
    assert.equal(validSizes(sku,[1]),false);
    assert.equal(validSizes(sku,[...zero,1]),false);
    assert.equal(validSizes(sku,[1000,...zero.slice(1)]),true);
    for (const bad of [-1,0.5,NaN,Infinity,1000]) {
      assert.equal(validSizes(sku,[bad,2,...zero.slice(2)]),false);
    }
    const cart=make(sku,[1,2]);
    cart.items[0].product.stockQuantity=2;
    assert.equal(checkout(cart),null);
    assert.equal(cartQuote(cart),null);
  });
}
