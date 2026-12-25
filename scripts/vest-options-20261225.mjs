import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'vest-model-color-size-20261225';
const names = [
  "Filesiz / Yeşil / S",
  "Filesiz / Yeşil / M",
  "Filesiz / Yeşil / L",
  "Filesiz / Yeşil / XL",
  "Filesiz / Yeşil / XXL",
  "Filesiz / Yeşil / XXXL",
  "Filesiz / Turuncu / S",
  "Filesiz / Turuncu / M",
  "Filesiz / Turuncu / L",
  "Filesiz / Turuncu / XL",
  "Filesiz / Turuncu / XXL",
  "Filesiz / Turuncu / XXXL",
  "Fileli / Yeşil / S",
  "Fileli / Yeşil / M",
  "Fileli / Yeşil / L",
  "Fileli / Yeşil / XL",
  "Fileli / Yeşil / XXL",
  "Fileli / Yeşil / XXXL",
  "Fileli / Turuncu / S",
  "Fileli / Turuncu / M",
  "Fileli / Turuncu / L",
  "Fileli / Turuncu / XL",
  "Fileli / Turuncu / XXL",
  "Fileli / Turuncu / XXXL"
];
const description = "Filesiz — Fosforlu renkleri ve reflektör şeritleriyle görünürlüğü artırır. Hafif tasarımı gün boyu rahat kullanım sağlar. %100 polyester, dayanıklı kumaş, 360° görünürlük sağlayan reflektör şeritler, Çok cepli tasarım.\n\nFileli — Hafif ve nefes alabilen fileli kumaşı sıcak ortamlarda rahatlık sağlar. Fosforlu renkleri ve reflektör şeritleriyle görünürlüğü artırır. Hava geçiren delikli kumaş, 360° görünürlük sağlayan reflektör şeritler, Çok cepli tasarım.\n\nHer iki model de fosforlu yeşil ve turuncu renk seçenekleriyle sunulur. İnşaat, yol çalışmaları ve sanayi alanlarında kullanıma uygundur.";

export async function upgradeVest(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const product = await tx.product.findUnique({
    where:{sku:'CG-010'},
    select:{id:true,slug:true,isActive:true,description:true,shortDescription:true,variantType:true,
      variants:{where:{isActive:true},select:{id:true,name:true,sku:true,stock:true}}}
  });
  assert(product?.isActive && product.slug==='reflektorlu-is-yelegi');
  const old = product.variants;
  assert.equal(old.length,6);
  const additions = names.map((name,i)=>{
    const [model,color,size] = name.split(' / ');
    const source = old.find(v=>v.name===size && v.sku==='CG-010-'+size);
    assert(source,'Unexpected size configuration');
    const sku = ['CG-010',model==='Fileli'?'FL':'FS',color==='Yeşil'?'YS':'TR',size].join('-');
    return {productId:product.id,sku,name,stock:source.stock,isActive:true,sortOrder:i+1};
  });
  const skus = additions.map(v=>v.sku);
  assert.equal(new Set(skus).size,24);
  const query = {sku:{in:skus}};
  assert.equal(await tx.productVariant.count({where:query}),0);
  assert.equal(await tx.product.count({where:query}),0);
  const archived=await tx.productVariant.updateMany({
    where:{productId:product.id,id:{in:old.map(v=>v.id)},isActive:true},data:{isActive:false}
  });
  assert.equal(archived.count,6);
  await tx.productVariant.createMany({data:additions});
  await tx.product.update({where:{id:product.id},data:{
    variantType:'Model / Renk / Beden',
    ...(!product.description?.trim()?{description}:{}),
    ...(!product.shortDescription?.trim()?{shortDescription:'Fileli ve filesiz reflektörlü iş güvenliği yeleği. Fosforlu yeşil ve turuncu renklerde, S ile XXXL arası bedenlerde.'}:{}),
  }});
  assert.equal(await tx.productVariant.count({where:{productId:product.id,isActive:true}}),24);
  await tx.auditLog.create({data:{id:batch,action:'vest_options_updated',entity:'Product',entityId:product.id,
    metadata:JSON.stringify({previous:product,added:skus})}});
}

if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(upgradeVest,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('Vest migration verified');
  } catch (err) {
    console.error('Vest transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
