import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const batch='baymax-shoes-20261225';
const models=[["MAX FLEX - 05 AIR Mavi","max-flex-05-air-mavi","air-mavi",[["S1",4350]]],
  ["MAX FLEX - 05 AIR Gri","max-flex-05-air-gri","air-gri",[["S1",4350]]],
  ["BX-01","bx-01","bx-01",[["S1",3120],["S1P",3320]]],
  ["BX-02","bx-02","bx-02",[["S2",3120],["S3",3320]]],
  ["BX-03","bx-03","bx-03",[["S2",3600],["S3",3800]]],
  ["BX-07","bx-07","bx-07",[["S2",3450],["S3",3630]]],
  ["BX-08 ARMOR","bx-08-armor","bx-08",[["S1",4040],["S1P",4230]]]];
const images=["air-mavi","air-mavi-yan","air-mavi-arka","air-mavi-taban","air-mavi-katalog","air-gri","air-gri-yan","air-gri-arka","air-gri-taban","air-gri-katalog","bx-01","bx-02","bx-03","bx-07","bx-08","bx-08-yan","bx-08-on","bx-08-katalog"];
export function listings() {
  return models.map(([title,slug,key,options])=>{
    const air=key.startsWith('air-');
    const sku='BM-'+slug.toUpperCase();
    const name=title+(air?' Kompozit':' Çelik Burun')+' İş Güvenlik Ayakkabısı';
    const protection=options.map(([grade])=>grade+' ('+(air?'Kompozit Burun':(grade==='S1P'||grade==='S3')?'Çelik Burun + Çelik Ara Taban':'Çelik Burun')+')').join(' · ');
    const variants=options.flatMap(([grade,cents],index)=>Array.from({length:13},(_,i)=>({
      sku:sku+'-'+grade+'-'+(36+i), name:grade+' / '+(36+i), price:cents/100,eurSalePrice:(cents/100).toFixed(2),
      stock:1000,sortOrder:index*13+i+1,isActive:true
    })));
    const pictures=images.filter(s=>s===key||s.startsWith(key+'-')).map((s,i)=>({
      url:'/images/baymax/'+s+'.webp',altText:name+' · '+(i+1),isPrimary:i===0,sortOrder:i+1
    }));
    assert(pictures.length && pictures[0].url.endsWith('/'+key+'.webp'));
    return {sku,name,slug:'baymax-'+slug,unit:'çift',stockUnit:'çift',currencyCode:'EUR',pricingMode:'FIXED',
      regularPrice:variants[0].price,eurSalePrice:variants[0].eurSalePrice,
      isActive:true,stockQuantity:1000,isNew:air,variantType:'Koruma sınıfı / Numara',
      shortDescription:protection+' · 36–48 numara',
      description:protection+'. 36–48 numara. Kutu adeti 1 çift, koli adeti 10 çift.',
      images:{create:pictures},variants:{create:variants}};
  });
}

export async function importShoes(tx) {
  if(await tx.auditLog.findUnique({where:{id:batch}}))return;
  const anchor=await tx.product.findUnique({where:{sku:'CG-050'},select:{categoryId:true,name:true,sortOrder:true,category:{select:{isActive:true}}}});
  assert(anchor?.categoryId && anchor.category?.isActive && anchor.name.toLocaleLowerCase('tr-TR').includes('ayakkab'));
  const rows=listings();
  const skus=rows.flatMap(row=>[row.sku,...row.variants.create.map(v=>v.sku)]);
  assert.equal(new Set(skus).size,163);
  const or=[{sku:{in:skus}},{slug:{in:rows.map(r=>r.slug)}},{name:{in:rows.map(r=>r.name)}}];
  assert.equal(await tx.product.count({where:{OR:or}}),0);
  assert.equal(await tx.productVariant.count({where:{sku:{in:skus}}}),0);
  const brand=await tx.brand.findFirst({where:{OR:[{slug:'baymax'},{name:{equals:'Baymax',mode:'insensitive'}}]}})
    ??await tx.brand.create({data:{name:'Baymax',slug:'baymax'}});
  assert(brand.isActive && brand.name.trim().toLowerCase()==='baymax');
  const added=[];
  for(const row of rows){
    const saved=await tx.product.create({data:{...row,brandId:brand.id,categoryId:anchor.categoryId,sortOrder:anchor.sortOrder+1},
      select:{id:true,sku:true,variants:{select:{sku:true,eurSalePrice:true,stock:true}},_count:{select:{images:true}}}});
    assert.equal(saved._count.images,row.images.create.length);
    assert.equal(saved.variants.length,row.variants.create.length);
    for(const variant of saved.variants){
      const src=row.variants.create.find(v=>v.sku===variant.sku);
      assert(src && variant.eurSalePrice.equals(src.eurSalePrice) && variant.stock===1000);
    }
    added.push({sku:saved.sku,id:saved.id});
  }
  await tx.auditLog.create({data:{id:batch,action:'baymax_shoes_added',entity:'Product',entityId:batch,metadata:JSON.stringify({added})}});
}
if(process.env.CONTEXT==='production'){
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  for(const name of images)assert(existsSync('public/images/baymax/'+name+'.webp'));
  const client=new PrismaClient();
  try{
    await client.$transaction(importShoes,{isolationLevel:'Serializable',timeout:45000,maxWait:10000});
    console.log('Baymax product and price verification completed');
  }catch(err){
    console.error('Baymax import rolled back',err.code??err.name,err.lineNumber??'');
    process.exitCode=1;
  }finally{await client.$disconnect();}
}
