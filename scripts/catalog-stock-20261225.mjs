import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'demiray-stock-1000-sizes-20261225';
const upper = ['S','M','L','XL','XXL','XXXL'];
const plan = {'CG-010': upper,'CG-020': upper,'CG-030':['32','34','36','38','40','42','44']};
const target = 1000;
const catalog = {sku:{not:{startsWith:'DEV-'}}};

export async function applyCatalog(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const products = await tx.product.findMany({
    where:catalog,select:{id:true,sku:true,stockQuantity:true,variantType:true,unit:true,isActive:true,
      variants:{select:{id:true,stock:true,isActive:true}}}
  });
  const additions = [];
  for (const [sku,sizes] of Object.entries(plan)) {
    const p = products.find(item=>item.sku===sku);
    assert(p?.isActive && ['ad','adet'].includes(p.unit.toLowerCase()),'Unexpected catalog');
    assert(!p.variants.some(v=>v.isActive),'Active variants already present');
    sizes.forEach((name,i)=>additions.push({productId:p.id,name,sku:sku+'-'+name,sortOrder:i+1,stock:target,isActive:true}));
  }
  const candidates = {sku:{in:additions.map(a=>a.sku)}};
  assert.equal(await tx.productVariant.count({where:candidates}),0);
  assert.equal(await tx.product.count({where:candidates}),0);
  const movements = products.filter(p=>p.stockQuantity!==target).map(p=>({
    productId:p.id,type:'MANUAL_ADJUSTMENT',quantity:target-p.stockQuantity,source:batch,
    reason:'Toplu stok güncellemesi · 1000'
  }));
  if (movements.length) await tx.inventoryMovement.createMany({data:movements});
  await tx.product.updateMany({where:{...catalog,stockQuantity:{not:target}},data:{stockQuantity:target}});
  await tx.productVariant.updateMany({where:{product:catalog,stock:{not:target}},data:{stock:target}});
  await tx.product.updateMany({where:{sku:{in:Object.keys(plan)}},data:{variantType:'Beden'}});
  await tx.productVariant.createMany({data:additions});
  assert.equal(await tx.product.count({where:{...catalog,stockQuantity:{not:target}}}),0);
  assert.equal(await tx.productVariant.count({where:{product:catalog,stock:{not:target}}}),0);
  assert.equal(await tx.productVariant.count({where:{...candidates,isActive:true}}),19);
  await tx.auditLog.create({data:{id:batch,action:'catalog_stock_and_sizes',entity:'Product',entityId:batch,
    metadata:JSON.stringify({target,products,added:additions.map(a=>a.sku)})}});
}

if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(applyCatalog,{isolationLevel:'Serializable',timeout:45000,maxWait:10000});
    console.log('Catalog stock and sizes verified');
  } catch (err) {
    console.error('Catalog transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
