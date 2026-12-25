import { PrismaClient, Prisma } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'cg-170-numbers-20261225';
const sku = 'CG-170';
const sizes = Array.from({length:13}, (_,i)=>String(36+i));

export async function addWelderSizes(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const product = await tx.product.findUnique({
    where:{sku},
    select:{id:true,sku:true,name:true,isActive:true,variantType:true,stockQuantity:true,
      pricingMode:true,currencyCode:true,eurSalePrice:true,regularPrice:true,salePrice:true,
      _count:{select:{variants:true}}}
  });
  assert(product?.isActive && product.sku===sku && product.name.toLocaleLowerCase('tr-TR').includes('kaynak'));
  assert.equal(product._count.variants,0);
  assert.equal(product.pricingMode,'FIXED');
  const price=product.eurSalePrice ?? (product.currencyCode==='EUR'
    ? new Prisma.Decimal(product.salePrice ?? product.regularPrice) : null);
  assert(price?.equals('46.64'));
  const data=sizes.map((name,i)=>({
    productId:product.id,sku:sku+'-'+name,name,stock:product.stockQuantity,
    eurSalePrice:price,sortOrder:i+1,isActive:true
  }));
  const skus=data.map(row=>row.sku);
  const where={sku:{in:skus}};
  assert.equal(await tx.product.count({where}),0);
  assert.equal(await tx.productVariant.count({where}),0);
  const created = await tx.productVariant.createMany({data});
  assert.equal(created.count,sizes.length);
  await tx.product.update({where:{id:product.id},data:{variantType:'Numara'}});
  assert.equal(await tx.productVariant.count({where:{
    productId:product.id,isActive:true,stock:product.stockQuantity,eurSalePrice:price
  }}),sizes.length);
  await tx.auditLog.create({data:{id:batch,action:'welder_sizes_added',entity:'Product',entityId:product.id,
    metadata:JSON.stringify({previousType:product.variantType,added:skus})}});
}
if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(addWelderSizes,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('CG-170 sizes verified');
  } catch (err) {
    console.error('CG-170 transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
