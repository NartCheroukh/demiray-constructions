import { getCatalogTerminology } from './storefront-catalog-curated';
import { prisma } from '@/lib/prisma';
import { getBuiltinTranslations, supportedLocales } from '@/lib/i18n';
import { hashTranslationSource } from '@/lib/deepl';
import { createTranslationLookup } from '@/lib/translation-lookup';
import { rankCatalog, type SearchDocument } from '@/lib/catalog-search';

async function buildIndex() {
  const products = await prisma.product.findMany({
      where:{isActive:true, sku:{not:{startsWith:'DEV-'}}},
      select:{id:true,name:true,slug:true,sku:true,description:true,shortDescription:true,unit:true,
        brand:{select:{name:true}},category:{select:{name:true}},
        attributes:{select:{key:true,value:true}},variants:{where:{isActive:true},select:{name:true,sku:true}},
        images:{orderBy:[{isPrimary:'desc'},{sortOrder:'asc'}],take:1,select:{url:true}},
      },
  });
  const labels = [...new Set(products.flatMap(p=>[p.name,p.category?.name,...p.variants.map(v=>v.name),...p.attributes.map(a=>a.key)].filter((s):s is string=>Boolean(s))))];
  const codes=supportedLocales.filter(l=>l.code!=='tr').map(l=>l.code);
  const maps=codes.map(code=>createTranslationLookup({...getBuiltinTranslations(code), ...getCatalogTerminology(code)}));
  const rows=await prisma.siteTranslation.findMany({where:{locale:{in:codes},source:{in:labels}},select:{source:true,value:true,sourceHash:true,locale:true,isManual:true}});
  const aliases=new Map<string,string[]>();
  const terms = new Map<string, Record<string,string>>(codes.map(code => [code, getCatalogTerminology(code)]));
  for(const row of rows)if((row.isManual || !Object.hasOwn(terms.get(row.locale) ?? {}, row.source)) && row.value.trim() && row.sourceHash===hashTranslationSource(row.source))aliases.set(row.source,[...(aliases.get(row.source)??[]),row.value]);
  const documents:SearchDocument[]=products.map(p=>{
    const labels=[p.name,p.category?.name,...p.variants.map(v=>v.name),...p.attributes.map(a=>a.key)].filter((s):s is string=>Boolean(s));
    return {id:p.id,name:p.name,sku:p.sku,aliases:[...maps.flatMap(map=>labels.map(s=>map(s)).filter((value):value is string=>Boolean(value))),...labels.flatMap(s=>aliases.get(s)??[])],
      fields:[p.sku,p.unit,p.brand?.name,p.category?.name,p.description?.slice(0,1500),p.shortDescription,
        ...p.variants.flatMap(v=>[v.sku,v.name]),...p.attributes.flatMap(a=>[a.key,a.value])].filter((s):s is string=>Boolean(s))};
  });
  return {products,documents};
}
let cached: {expires:number; value:Awaited<ReturnType<typeof buildIndex>>}|undefined;
let pending: ReturnType<typeof buildIndex>|undefined;
async function getIndex(){
  if(cached && cached.expires>Date.now()) return cached.value;
  if(!pending) pending=buildIndex().then(value=>{cached={value,expires:Date.now()+60_000};return value;}).finally(()=>{pending=undefined;});
  return pending;
}

export async function searchCatalog(query:string){
  const index=await getIndex();
  const products=new Map(index.products.map(p=>[p.id,p]));
  return rankCatalog(query,index.documents).flatMap(({id})=>{const p=products.get(id);return p?[p]:[];});
}
