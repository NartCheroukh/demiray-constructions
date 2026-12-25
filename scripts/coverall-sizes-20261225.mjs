import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';

const batch = 'coverall-sizes-20261225';
const sizes = ['S','M','L','XL','XXL','XXXL'];
export async function upgradeCoverall(tx) {
  if (await tx.auditLog.findUnique({where:{id:batch}})) return;
  const product = await tx.product.findUnique({
    where:{sku:'CG-040'},
    select:{id:true,slug:true,isActive:true,stockQuantity:true,unit:true,variantType:true,
      variants:{where:{isActive:true},select:{id:true}}}
  });
  assert(product?.isActive && product.slug==='kimyasal-koruyucu-tulum');
  assert.equal(product.variants.length,0);
  assert(['ad','adet'].includes(product.unit.toLowerCase()));
  const data=sizes.map((name,i)=>({productId:product.id,sku:'CG-040-'+name,name,
    stock:product.stockQuantity,isActive:true,sortOrder:i+1}));
  const skus=data.map(v=>v.sku);
  const query={sku:{in:skus}};
  assert.equal(await tx.productVariant.count({where:query}),0);
  assert.equal(await tx.product.count({where:query}),0);
  await tx.productVariant.createMany({data});
  await tx.product.update({where:{id:product.id},data:{variantType:'Beden'}});
  assert.equal(await tx.productVariant.count({where:{productId:product.id,isActive:true}}),6);
  await tx.auditLog.create({data:{id:batch,action:'coverall_sizes_added',entity:'Product',entityId:product.id,
    metadata:JSON.stringify({previous:product,added:skus})}});
}
if (process.env.CONTEXT==='production') {
  assert.equal(process.env.SITE_ID,'ff85a211-d41c-4a6b-a27d-aa2c1a43a3e3');
  assert.equal(process.env.BRANCH,'main');
  assert(process.env.DATABASE_URL);
  const client=new PrismaClient();
  try {
    await client.$transaction(upgradeCoverall,{isolationLevel:'Serializable',timeout:30000,maxWait:10000});
    console.log('Coverall migration verified');
  } catch (err) {
    console.error('Coverall transaction failed',err.code ?? err.name);
    process.exitCode=1;
  } finally {await client.$disconnect();}
}
