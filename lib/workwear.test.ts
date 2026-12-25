import assert from 'node:assert/strict';
import {test} from 'node:test';
import {coatColors,coatSizes,sizeRule,validSizes,vestOptions,vestGroups} from './workwear';
import {cartQuote} from './cart-quote';
import {checkout} from './checkout';

function make(sku:string,counts:number[]) {
  const sizes=sizeRule(sku)!.sizes;
  const product={id:sku,name:sku,sku,unit:'adet',stockUnit:null,isActive:true,stockQuantity:1000,vatRate:20,
    _count:{variants:sizes.length},currencyCode:'EUR',pricingMode:'FIXED',regularPrice:sku==='CG-040'?31.09:sku==='CG-010'?3.45:sku==='CG-020'?41.45:24.18};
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
test('series are complete, equally distributed and priced per piece',()=>{
  const coat=make('CG-020',[1,1,1,1,1,1]);
  const trousers=make('CG-030',[2,2,2,2,2,2,2]);
  assert.equal(checkout(coat)?.total,248.7);
  assert.equal(checkout(trousers)?.total,338.52);
  assert.deepEqual(checkout(trousers)?.items.map(i=>i.variantSnapshot),['32','34','36','38','40','42','44'].map(size=>'Lacivert / '+size));
  assert.equal(checkout(make('CG-020',[6])),null);
  assert.equal(checkout(make('CG-030',[1,1,1,1,1,1])),null);
  assert.equal(cartQuote(make('CG-030',[2,1,1,1,1,1,1])),null);
  assert.equal(checkout({id:'c',items:[...coat.items,...trousers.items,...make('CG-010',[11]).items]}),null);
  coat.items[0].variant.stock=0;
  assert.equal(checkout(coat),null);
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
test('coveralls require a full S–XXXL series for each selected color',()=>{
  const sku='CG-040';
  const sizes=['S','M','L','XL','XXL','XXXL'];
  const series=(yellow:number,orange:number)=>[...sizes.map(()=>yellow),...sizes.map(()=>orange)];
  assert.deepEqual(sizeRule(sku)?.sizes,['Sarı','Turuncu'].flatMap(color=>sizes.map(size=>color+' / '+size)));
  for (const counts of [series(1,0),series(0,1)]) {
    const color=counts[0]?'Sarı':'Turuncu';
    const cart=make(sku,counts);
    const order=checkout(cart);
    assert.equal(order?.total,186.54);
    assert.ok(order?.items.every(item=>item.price===31.09));
    assert.deepEqual(order?.items.map(item=>item.variantSnapshot),sizes.map(size=>color+' / '+size));
    assert.ok(cartQuote(cart)?.lines.every(line=>line.includes(color)));
    cart.items[0].variant.name='S';
    assert.equal(checkout(cart),null);
  }
  assert.equal(checkout(make(sku,series(1,1)))?.total,373.08);
  assert.equal(checkout(make(sku,series(1,2)))?.total,559.62);
  assert.equal(validSizes(sku,series(0,0)),false);
  assert.equal(validSizes(sku,series(83,83)),true);
  for(const counts of [[6],[1,1,1,1,1],[1,1,1,1,1,2],[1,1,1,0,0,0,0,0,0,1,1,1],series(83,84)]) {
    assert.equal(checkout(make(sku,counts)),null);
    assert.equal(cartQuote(make(sku,counts)),null);
  }
});
test('coat color series are complete per color and preserve sizes, price and stock',()=>{
  const colors = coatColors.length;
  const series = (index:number,n:number)=>coatColors.flatMap((_,i)=>coatSizes.map(()=>i===index?n:0));
  for (let i=0;i<colors;i++) {
    const single=make('CG-020',series(i,1));
    const order=checkout(single);
    assert.equal(order?.total,248.70);
    assert.deepEqual(order?.items.map(row=>row.variantSnapshot),coatSizes.map(size=>coatColors[i].name+' / '+size));
    assert.ok(cartQuote(single)?.lines.every(line=>line.includes(coatColors[i].name)));
    single.items[0].variant.name='S';
    assert.equal(checkout(single),null);
  }
  assert.equal(validSizes('CG-020',series(0,0)),false);
  assert.equal(validSizes('CG-020',series(0,167)),false);
  assert.equal(validSizes('CG-020',series(0,166)),true);
  if (colors>1) {
    const both=series(0,1).map((n,i)=>n+series(1,2)[i]);
    assert.equal(checkout(make('CG-020',both))?.total,746.10);
    const mixed=series(0,1);
    mixed[0]=0; mixed[6]=1;
    assert.equal(checkout(make('CG-020',mixed)),null);
    assert.equal(cartQuote(make('CG-020',mixed)),null);
  }
});
test('navy and grey trousers require one of each size per color and series',()=>{
  const sku='CG-030';
  const sizes=['32','34','36','38','40','42','44'];
  const series=(navy:number,grey:number)=>[...sizes.map(()=>navy),...sizes.map(()=>grey)];
  assert.deepEqual(sizeRule(sku)?.sizes,['Lacivert','Gri'].flatMap(color=>sizes.map(size=>color+' / '+size)));
  for (const counts of [series(1,0),series(0,1)]) {
    const cart=make(sku,counts);
    const color=counts[0]?'Lacivert':'Gri';
    const order=checkout(cart);
    assert.equal(order?.total,169.26);
    assert.deepEqual(order?.items.map(i=>i.variantSnapshot),sizes.map(size=>color+' / '+size));
    assert.ok(cartQuote(cart)?.lines.every(line=>line.includes(color)));
    cart.items[0].variant.name='32';
    assert.equal(checkout(cart),null);
  }
  const both=checkout(make(sku,series(1,1)));
  assert.equal(both?.items.length,14);
  assert.equal(both?.total,338.52);
  assert.equal(checkout(make(sku,series(1,2)))?.total,507.78);
  const split=series(1,0);
  split[0]=0; split[7]=1;
  assert.equal(checkout(make(sku,split)),null);
  assert.equal(cartQuote(make(sku,split)),null);
  assert.equal(validSizes(sku,series(0,0)),false);
  assert.equal(validSizes(sku,series(71,71)),true);
  assert.equal(validSizes(sku,series(72,71)),false);
});
