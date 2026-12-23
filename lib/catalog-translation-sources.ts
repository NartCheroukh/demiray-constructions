import { prisma } from '@/lib/prisma';
import { builtinTranslationSources } from '@/lib/i18n';
import { storefrontExtraSources } from '@/lib/storefront-extra-sources';

type Source = { source:string; preserve:string[]; retryUntranslatedProductName?:boolean };

export async function collectTranslationSources(){
  const [products,categories] = await Promise.all([
    prisma.product.findMany({
      where:{isActive:true,sku:{not:{startsWith:'DEV-'}}},
      select:{name:true,sku:true,description:true,shortDescription:true,customsShippingNote:true,variantType:true,
        brand:{select:{name:true}},unit:true,stockUnit:true,attributes:{select:{key:true,value:true}},
        variants:{where:{isActive:true},select:{name:true,sku:true}}},
      orderBy:{id:'asc'},
    }),
    prisma.category.findMany({where:{isActive:true},select:{name:true,description:true},orderBy:{id:'asc'}}),
  ]);
  const sources=new Map<string,Source>();
  function add(source:string|null|undefined,preserve:string[]=[],retryUntranslatedProductName=false){
    if (!source?.trim() || !/\p{L}{2}/u.test(source) || source.length>4000) return;
    if (/^[\d\s.,x×/+-]+(?:mm|cm|m|kg|g|lt|l|mm²|m²|m³)?$/iu.test(source)) return;
    if(sources.has(source)) return;
    const technical=source.match(/\d+(?:[.,]\d+)?(?:\s?(?:mm²|m²|m³|mm|cm|kg|lt|m|g)\b)?/giu)??[];
    sources.set(source,{source, preserve:[...new Set([...preserve,...technical])].filter(s=>s.length<=200).slice(0,30),retryUntranslatedProductName});
  }
  // Priority: navigation/interface, all product names, then variants and descriptions.
  for(const category of categories) add(category.name);
  for(const source of [...storefrontExtraSources,...builtinTranslationSources]) add(source);
  for(const product of products){
    const nameIsSku=product.name===product.sku && /\s/u.test(product.name) && !/\d/u.test(product.name);
    add(product.name,[...(nameIsSku?[]:[product.sku]),...(product.brand?[product.brand.name]:[])],nameIsSku);
  }
  for(const product of products){
    const preserve=[product.sku,...(product.brand?[product.brand.name]:[])];
    add(product.variantType,preserve);
    add(product.unit);add(product.stockUnit);
    for(const variant of product.variants){
      if(variant.name!==variant.sku&&variant.name!==product.sku) add(variant.name,preserve);
    }
    for(const attribute of product.attributes){
      add(attribute.key);
      if(!/^[A-Z0-9./\s-]+$/.test(attribute.value))add(attribute.value,preserve);
    }
  }
  for(const category of categories)add(category.description);
  for(const product of products){
    const preserve=[product.sku,...(product.brand?[product.brand.name]:[])];
    add(product.description?.trim(),preserve);add(product.shortDescription?.trim(),preserve);add(product.customsShippingNote,preserve);
  }
  return Array.from(sources.values());
}
