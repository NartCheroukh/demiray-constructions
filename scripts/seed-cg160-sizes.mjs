import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const sku = 'CG-160';
const batch = 'cg160-independent-sizes-v1';
const labels = ['S','M','L','XL','XXL','XXXL'];

export async function seedSuitSizes(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const suit = await tx.product.findUnique({
    where:{sku}, select:{id:true, name:true, isActive:true, unit:true, stockQuantity:true,
      variantType:true, eurSalePrice:true, variants:{select:{name:true,isActive:true}}},
  });
  assert(suit?.isActive && suit.name.toLocaleLowerCase('tr-TR').includes('elbise'));
  assert.equal(suit.unit.trim().toLowerCase(),'adet');
  if (suit.variants.length) {
    assert.equal(suit.variants.length,labels.length);
    assert(labels.every(label=>suit.variants.some(v=>v.isActive && v.name===label)));
    return;
  }
  const data=labels.map((name,i)=>({
    productId:suit.id, name, sku:sku+'-'+name, stock:suit.stockQuantity,
    eurSalePrice:suit.eurSalePrice, isActive:true, sortOrder:i+1,
  }));
  const added=data.map(v=>v.sku);
  const where={sku:{in:added}};
  assert.equal(await tx.product.count({where}),0);
  assert.equal(await tx.productVariant.count({where}),0);
  assert.equal((await tx.productVariant.createMany({data})).count,labels.length);
  await tx.product.update({where:{id:suit.id},data:{variantType:'Beden'}});
  await tx.auditLog.create({data:{id:batch,action:'add_suit_sizes',entity:'Product',entityId:suit.id,
    metadata:JSON.stringify({previousType:suit.variantType,added})}});
}

if (process.env.CONTEXT==='production' && process.env.SITE_ID==='ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3' && process.env.BRANCH==='main') {
  const client=new PrismaClient();
  try {
    await client.$transaction(seedSuitSizes,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('CG-160 sizes ready');
  } catch (err) {
    console.error('CG-160 size verification failed',err.code ?? err.name);
    process.exitCode=1;
  } finally { await client.$disconnect(); }
}
