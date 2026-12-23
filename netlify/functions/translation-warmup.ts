import { prisma } from '../../lib/prisma';
import { collectTranslationSources } from '../../lib/catalog-translation-sources';
import { getBuiltinTranslations, isLocale } from '../../lib/i18n';
import { getDeepLRequestCharacters, getDeepLUsage, hashTranslationSource, isDeepLTargetSupported } from '../../lib/deepl';
import { translateTextWithDeepLService } from '../../lib/translation-service';
import { createTranslationLookup, translationKey } from '../../lib/translation-lookup';

const intervalMs=5*60*1000;
const remainingReserve=10_000;

export default async function handler() {
  if (process.env.CONTEXT && process.env.CONTEXT !== 'production') return new Response('Skipped');
  if (!process.env.DEEPL_API_KEY) return new Response('DeepL not configured');
  const started=Date.now();
  try {
    const [sources,settings,usage]=await Promise.all([
      collectTranslationSources(),
      prisma.siteLocale.findMany({where:{isActive:true},select:{code:true},orderBy:{code:'asc'}}),
      getDeepLUsage(),
    ]);
    const locales=settings.map(s=>s.code).filter(isLocale).filter(code=>code!=='tr');
    if(!locales.length) return new Response('No active languages');
    const locale=locales[Math.floor(Date.now()/intervalMs)%locales.length];
    const builtin=createTranslationLookup(getBuiltinTranslations(locale));
    const records=await prisma.siteTranslation.findMany({where:{locale},select:{source:true,value:true,sourceHash:true,isManual:true,provider:true}});
    const bySource=new Map(records.map(row=>[row.source,row]));
    const missing=sources.filter(item=>{
      const row=bySource.get(item.source);
      if(row?.isManual) return false;
      const curated=builtin(item.source);
      if(curated && translationKey(curated)!==translationKey(item.source)) return false;
      return !row || !row.value.trim() || row.sourceHash!==hashTranslationSource(item.source) ||
        (item.retryUntranslatedProductName && row.provider==='DEEPL' && translationKey(row.value)===translationKey(item.source));
    });
    const unresolved=sources.filter(item=>{
      const row=bySource.get(item.source);
      return item.retryUntranslatedProductName && row?.provider==='DEEPL_PRODUCT_NAME' &&
        translationKey(row.value)===translationKey(item.source) && translationKey(builtin(item.source)??item.source)===translationKey(item.source);
    });
    console.log('Translation coverage', {locale,total:sources.length,missing:missing.length,retryNeedsReview:unresolved.length,manualStale:sources.filter(s=>{const row=bySource.get(s.source);return row?.isManual && (!row.value.trim() || row.sourceHash!==hashTranslationSource(s.source));}).length});
    if(!missing.length || usage.charactersRemaining<=remainingReserve) return new Response('No work or quota available');
    if(!await isDeepLTargetSupported(locale)) {
      console.warn('Translation target not supported by configured DeepL account',locale);
      return new Response('Target unsupported');
    }
    // Prioritize product names, not long descriptions. A Free API endpoint has
    // a hard quota; use only that existing allowance, never raise a paid limit.
    const freeEndpoint = new URL(process.env.DEEPL_API_URL || 'https://api-free.deepl.com/v2').hostname==='api-free.deepl.com';
    const dailyLimit=freeEndpoint?100_000:10_000;
    const budget=Math.min(freeEndpoint?7000:2500,usage.charactersRemaining-remainingReserve);
    let reserved=0;
    const batch=missing.filter(item=>{
      const characters=getDeepLRequestCharacters(item.source,item.preserve);
      if(reserved+characters>budget) return false;
      reserved+=characters;return true;
    }).slice(0,40);
    if(!batch.length && missing.length && getDeepLRequestCharacters(missing[0].source,missing[0].preserve)<=budget) batch.push(missing[0]);
    let completed=0, failed=0;
    for(let i=0;i<batch.length && Date.now()-started<10_000;i+=20){
      const results=await Promise.all(batch.slice(i,i+20).map(item=>translateTextWithDeepLService(
        {source:item.source,locale,preserve:item.preserve},{dailyLimit,retryUntranslatedProductName:item.retryUntranslatedProductName},
      )));
      completed+=results.filter(r=>r.value).length;
      failed+=results.filter(r=>r.error).length;
      if(results.every(r=>r.error)) break;
    }
    console.log('Translation warmup', {locale,completed,failed,elapsedMs:Date.now()-started});
    return new Response('OK');
  } catch(error){
    console.error('Translation warmup failed',error instanceof Error?error.message:'Unknown error');
    return new Response('Translation warmup failed',{status:500});
  }
}
