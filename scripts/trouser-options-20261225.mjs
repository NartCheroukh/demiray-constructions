import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'trousers-color-size-20261225';
const sizes = ['32','34','36','38','40','42','44'];
const colors = [{"name":"Lacivert","swatch":"#263963","code":"LC"},{"name":"Gri","swatch":"#9798a3","code":"GR"}];
const description = "Reflektör Şeritli Gabardin İş Pantolonu\n\nDayanıklı gabardin kumaştan üretilmiş, reflektör şeritleri sayesinde yüksek görünürlük sağlayan konforlu iş pantolonu. Lacivert ve gri renk seçenekleriyle sunulur.";

export async function upgradeTrousers(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const product = await tx.product.findUnique({
    where:{sku:'CG-030'},
    select:{id:true,name:true,sku:true,isActive:true,description:true,shortDescription:true,variantType:true,
      variants:{where:{isActive:true},select:{id:true,name:true,sku:true,stock:true}}}
  });
  assert(product?.isActive && product.name.toLocaleLowerCase('tr-TR').includes('pantolon'));
  const old=product.variants;
  assert.equal(old.length,sizes.length);
  const data=colors.flatMap(({name,code},c)=>sizes.map((size,i)=>{
    const source=old.find(v=>v.name===size && v.sku==='CG-030-'+size);
    assert(source,'Unexpected trousers size');
    return {productId:product.id,sku:'CG-030-'+code+'-'+size,name:name+' / '+size,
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
    ...(!product.shortDescription?.trim()?{shortDescription:'Reflektör şeritli gabardin iş pantolonu. Renkler: '+colors.map(c=>c.name).join(', ')+'.'}:{}),
  }});
  assert.equal(await tx.productVariant.count({where:{productId:product.id,isActive:true}}),data.length);
  await tx.auditLog.create({data:{id:batch,action:'trousers_colors_added',entity:'Product',entityId:product.id,
    metadata:JSON.stringify({previous:product,added:skus})}});
}
if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(upgradeTrousers,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('Trousers migration verified');
  } catch (err) {
    console.error('Trousers transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
