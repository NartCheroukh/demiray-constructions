import { prisma } from '@/lib/prisma';
import { builtinTranslationSources } from '@/lib/i18n';
import { isDescriptiveName, translationKey } from '@/lib/translation-lookup';
import { getProjectPages } from '@/lib/project-pages';
import { getSiteContactSettings } from '@/lib/site-settings';
import { storefrontExtraSources } from '@/lib/storefront-extra-sources';

type Source = { source:string; preserve:string[]; retryUntranslatedProductName?:boolean };

export async function collectTranslationSources(){
  const [products,categories,projectPages,contact] = await Promise.all([
    prisma.product.findMany({
      where:{isActive:true,sku:{not:{startsWith:'DEV-'}}},
      select:{name:true,sku:true,description:true,shortDescription:true,customsShippingNote:true,variantType:true,
        brand:{select:{name:true}},unit:true,stockUnit:true,attributes:{select:{key:true,value:true}},
        variants:{where:{isActive:true},select:{name:true,sku:true}}},
      orderBy:{id:'asc'},
    }),
    prisma.category.findMany({where:{isActive:true},select:{name:true,description:true},orderBy:{id:'asc'}}),
    getProjectPages(),
    getSiteContactSettings({useDefaultAddress:false}),
  ]);
  const sources=new Map<string,Source>();
  function add(source:string|null|undefined,preserve:string[]=[],retryUntranslatedProductName=false){
    if (!source?.trim() || !/\p{L}{2}/u.test(source) || source.length>4000) return;
    if (/^[\d\s.,x×/+-]+(?:mm|cm|m|kg|g|lt|l|mm²|m²|m³)?$/iu.test(source)) return;
    if(sources.has(source)) {
      if(retryUntranslatedProductName) sources.get(source)!.retryUntranslatedProductName=true;
      return;
    }
    const technical=source.match(/\d+(?:[.,]\d+)?(?:\s?(?:mm²|m²|m³|mm|cm|kg|lt|m|g)\b)?/giu)??[];
    sources.set(source,{source, preserve:[...new Set([...preserve,...technical])].filter(s=>s.length<=200).slice(0,30),retryUntranslatedProductName});
  }
  // Priority: navigation/interface, all product names, then variants and descriptions.
  for(const category of categories) add(category.name);
  for(const page of projectPages) {
    add(page.title);add(page.intro);add(page.drawingHeading);
    for(const line of page.requestHeading.split('\n'))add(line);
    add(page.drawingContent);add(page.additionalContent1);add(page.additionalContent2);
  }
  add(contact.headerAnnouncement);add(contact.brandSubtitle);add(contact.workingHours);
  for(const label of [...contact.emailLabels,...contact.phoneContacts.map(item=>item.label),...contact.offices.map(item=>item.name)])add(label);
  for(const product of products){
    const descriptive=isDescriptiveName(product.name);
    const preserve=[product.sku,product.brand?.name].filter((value):value is string=>Boolean(value && (!descriptive || translationKey(value)!==translationKey(product.name))));
    add(product.name,preserve,descriptive);
  }
  for(const source of [...storefrontExtraSources,...builtinTranslationSources]) add(source);
  for(const product of products){
    const preserve=[product.sku,...(product.brand?[product.brand.name]:[])];
    add(product.variantType,preserve);
    add(product.unit);add(product.unit?.toLocaleLowerCase('tr-TR'));add(product.stockUnit);add(product.stockUnit?.toLocaleLowerCase('tr-TR'));
    for(const variant of product.variants){
      if(isDescriptiveName(variant.name)|| (variant.name!==variant.sku&&variant.name!==product.sku)) add(variant.name,preserve.filter(term=>translationKey(term)!==translationKey(variant.name)),isDescriptiveName(variant.name));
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
