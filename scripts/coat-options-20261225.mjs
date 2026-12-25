import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'coat-color-size-20261225';
const sizes = ['S','M','L','XL','XXL','XXXL'];
const colors = [{"name":"Yeşil","swatch":"#c4ed39","code":"YS"},{"name":"Turuncu","swatch":"#ff762c","code":"TR"}];
const description = "Kapüşonlu reflektörlü iş montunun gövdesinde ve kollarında geniş reflektör şeritler bulunur. Fosforlu dış yüzey ve şeritler, saha çalışmalarında fark edilmeyi kolaylaştırır. Yüksek yakalı montun önünde fermuar ve göğüs kısmında iki fermuarlı cep yer alır. Mont, yeşil ve turuncu renklerde sunulur.";

export async function upgradeCoat(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const product = await tx.product.findUnique({
    where:{sku:'CG-020'},
    select:{id:true,name:true,sku:true,isActive:true,description:true,shortDescription:true,variantType:true,
      variants:{where:{isActive:true},select:{id:true,name:true,sku:true,stock:true}}}
  });
  assert(product?.isActive && product.name.toLocaleLowerCase('tr-TR').includes('mont'));
  const old=product.variants;
  assert.equal(old.length,sizes.length);
  const data=colors.flatMap(({name,code},c)=>sizes.map((size,i)=>{
    const source=old.find(v=>v.name===size && v.sku==='CG-020-'+size);
    assert(source,'Unexpected coat size');
    return {productId:product.id,sku:'CG-020-'+code+'-'+size,name:name+' / '+size,
      stock:source.stock,sortOrder:c*sizes.length+i+1,isActive:true};
  }));
  const skus=data.map(item=>item.sku);
  assert.equal(new Set(skus).size,colors.length*sizes.length);
  const query={sku:{in:skus}};
  assert.equal(await tx.productVariant.count({where:query}),0);
  assert.equal(await tx.product.count({where:query}),0);
  const archived=await tx.productVariant.updateMany({
    where:{productId:product.id,id:{in:old.map(v=>v.id)},isActive:true},data:{isActive:false}
  });
  assert.equal(archived.count,sizes.length);
  await tx.productVariant.createMany({data});
  await tx.product.update({where:{id:product.id},data:{
    variantType:'Renk / Beden',
    description:[product.description?.trim(),description].filter(Boolean).join('\n\n'),
    ...(!product.shortDescription?.trim()?{shortDescription:'Kapüşonlu reflektörlü iş montu. Renkler: '+colors.map(c=>c.name).join(', ')+'.'}:{}),
  }});
  assert.equal(await tx.productVariant.count({where:{productId:product.id,isActive:true}}),data.length);
  await tx.auditLog.create({data:{id:batch,action:'coat_colors_added',entity:'Product',entityId:product.id,
    metadata:JSON.stringify({previous:product,added:skus})}});
}
if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(upgradeCoat,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('Coat migration verified');
  } catch (err) {
    console.error('Coat transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
