import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch='baymax-variants-cg050-20261225';
const models=[["MAX FLEX - 05 AIR Mavi","max-flex-05-air-mavi","air-mavi",[["S1",4350]]],
  ["MAX FLEX - 05 AIR Gri","max-flex-05-air-gri","air-gri",[["S1",4350]]],
  ["BX-01","bx-01","bx-01",[["S1",3120],["S1P",3320]]],
  ["BX-02","bx-02","bx-02",[["S2",3120],["S3",3320]]],
  ["BX-03","bx-03","bx-03",[["S2",3600],["S3",3800]]],
  ["BX-07","bx-07","bx-07",[["S2",3450],["S3",3630]]],
  ["BX-08 ARMOR","bx-08-armor","bx-08",[["S1",4040],["S1P",4230]]]];

export async function groupShoes(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const parent=await tx.product.findUnique({where:{sku:'CG-050'},include:{
    images:true,variants:{where:{isActive:true}},category:{select:{isActive:true}}
  }});
  assert(parent?.isActive && parent.category?.isActive && parent.name.toLocaleLowerCase('tr-TR').includes('ayakkab'));
  assert.equal(parent.variants.length,0);
  const previous=await tx.auditLog.findUnique({where:{id:'baymax-shoes-20261225'}});
  const imported=JSON.parse(previous.metadata).added;
  assert.equal(imported.length,7);
  const rows=await tx.product.findMany({where:{id:{in:imported.map(r=>r.id)}},include:{
    images:{orderBy:{sortOrder:'asc'}},variants:{orderBy:{sortOrder:'asc'}}
  }});
  assert.equal(rows.length,7);
  assert(parent.images.length>0);
  const originalImage=parent.images.find(i=>i.isPrimary)??parent.images[0];
  assert(originalImage.url);
  const sale=65.64;
  const pictures=[],originals=[];
  let brandId=null;
  for(const [index,[label,slug,key,grades]] of models.entries()){
    const model=rows.find(p=>p.sku==='BM-'+slug.toUpperCase());
    assert(model?.isActive && model.categoryId===parent.categoryId && model.unit==='çift');
    assert(model.brandId && (!brandId || model.brandId===brandId));
    brandId=model.brandId;
    const imageUrl='/images/baymax/'+key+'.webp';
    assert.equal(model.images[0]?.url,imageUrl);
    for(const {url,altText,sortOrder} of model.images){
      pictures.push({productId:parent.id,url,altText,sortOrder:index*10+sortOrder,isPrimary:false});
    }
    assert.equal(model.variants.length,grades.length*13);
    for(const [pos,v] of model.variants.entries()){
      const [grade,cents]=grades[Math.floor(pos/13)];
      const size=36+pos%13;
      assert(v.isActive && v.sku===model.sku+'-'+grade+'-'+size && v.name===grade+' / '+size);
      assert(v.eurSalePrice.equals(cents/100));
      originals.push({id:v.id,productId:model.id,sku:v.sku,name:v.name,sortOrder:v.sortOrder,imageUrl:v.imageUrl,price:v.price,eurSalePrice:v.eurSalePrice,salePrice:v.salePrice});
    }
    const offset=index*100;
    const count=await tx.$executeRaw`UPDATE "ProductVariant" SET "productId"=${parent.id},
      "name"=${label} || ' / ' || "name","imageUrl"=${imageUrl},"price"=65.64,"eurSalePrice"=65.64,"salePrice"=NULL,"sortOrder"="sortOrder"+${offset}::integer
      WHERE "productId"=${model.id} AND "isActive"=true`;
    assert.equal(count,model.variants.length);
    await tx.cartItem.updateMany({where:{productId:model.id,variantId:{in:model.variants.map(v=>v.id)}},data:{productId:parent.id}});
  }
  assert.equal(originals.length,156);
  assert.equal(pictures.length,18);
  if(!originalImage.isPrimary)await tx.productImage.update({where:{id:originalImage.id},data:{isPrimary:true}});
  await tx.productImage.createMany({data:pictures});
  const archived=await tx.product.updateMany({where:{id:{in:rows.map(p=>p.id)},isActive:true},data:{isActive:false}});
  assert.equal(archived.count,7);
  await tx.product.update({where:{id:parent.id},data:{
    variantType:'Model / Koruma sınıfı / Numara',unit:'çift',stockUnit:'çift',brandId,
    pricingMode:'FIXED',currencyCode:'EUR',regularPrice:sale,eurSalePrice:sale,salePrice:null,
    shortDescription:'Baymax iş güvenliği ayakkabıları · 36–48 numara',
    description:'MAX FLEX - 05 AIR Mavi ve Gri modelleri kompozit burunludur. BX-01, BX-02, BX-03, BX-07 ve BX-08 ARMOR modelleri çelik burunludur. S1P ve S3 seçeneklerinde çelik ara taban bulunur. Kutu adeti 1 çift, koli adeti 10 çift.'
  }});
  const variants=await tx.productVariant.findMany({where:{productId:parent.id,isActive:true}});
  assert.equal(variants.length,156);
  for(const old of rows.flatMap(p=>p.variants)){
    const current=variants.find(v=>v.id===old.id);
    assert(current && current.sku===old.sku && current.stock===old.stock && current.eurSalePrice.equals(sale) && current.price===sale && current.salePrice===null);
    assert(current.name.endsWith(' / '+old.name) && current.imageUrl);
  }
  await tx.auditLog.create({data:{id:batch,action:'baymax_shoes_grouped',entity:'Product',entityId:parent.id,
    metadata:JSON.stringify({parent,imported,originals,pictures:pictures.map(p=>p.url)})}});
}
if(process.env.CONTEXT==='production'){
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try{
    await client.$transaction(groupShoes,{isolationLevel:'Serializable',timeout:60000,maxWait:10000});
    console.log('Baymax grouped variants verification completed');
  }catch(err){
    console.error('Baymax grouping rolled back',err.code??err.name,err.lineNumber??'');
    process.exitCode=1;
  }finally{await client.$disconnect();}
}
