import { prisma } from '../../lib/prisma';
import { collectTranslationSources } from '../../lib/catalog-translation-sources';
import { getBuiltinTranslations, isLocale } from '../../lib/i18n';
import { getDeepLRequestCharacters, getDeepLUsage, hashTranslationSource, isDeepLTargetSupported } from '../../lib/deepl';
import { translateTextWithDeepLService } from '../../lib/translation-service';

// Netlify runs scheduled functions only for production deploys.
// Existing automatic-translation DB budget remains the shared global guard.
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
    // Rotate deterministically, so every enabled language receives time.
    const locale=locales[Math.floor(Date.now()/900_000)%locales.length];
    const builtin=getBuiltinTranslations(locale);
    const records=await prisma.siteTranslation.findMany({where:{locale},select:{source:true,value:true,sourceHash:true,isManual:true,provider:true}});
    const bySource=new Map(records.map(row=>[row.source,row]));
    const missing=sources.filter(item=>{
      const row=bySource.get(item.source);
      if(row?.isManual) return false;
      if(builtin[item.source] && builtin[item.source]!==item.source) return false;
      return !row || !row.value.trim() || row.sourceHash!==hashTranslationSource(item.source) ||
        (item.retryUntranslatedProductName && row.provider==='DEEPL' && row.value===item.source);
    });
    console.log('Translation coverage', {locale,total:sources.length,missing:missing.length,manualStale:sources.filter(s=>{const row=bySource.get(s.source);return row?.isManual && (!row.value.trim() || row.sourceHash!==hashTranslationSource(s.source));}).length});
    if(!missing.length || usage.charactersRemaining<1000 || !await isDeepLTargetSupported(locale)) return new Response('No work or quota available');
    const budget=Math.min(2500,usage.charactersRemaining-1000);
    let reserved=0;
    const batch=missing.filter(item=>{
      const characters=getDeepLRequestCharacters(item.source,item.preserve);
      if(reserved+characters>budget) return false;
      reserved+=characters;return true;
    }).slice(0,12);
    // Larger fields are handled one at a time once the shorter labels are ready.
    if(!batch.length && missing.length && getDeepLRequestCharacters(missing[0].source,missing[0].preserve)<=usage.charactersRemaining-1000) batch.push(missing[0]);
    let completed=0;
    for(let i=0;i<batch.length && Date.now()-started<12_000;i+=4){
      const results=await Promise.all(batch.slice(i,i+4).map(item=>translateTextWithDeepLService(
        {source:item.source,locale,preserve:item.preserve},{dailyLimit:10_000,retryUntranslatedProductName:item.retryUntranslatedProductName},
      )));
      completed+=results.filter(r=>r.value).length;
      if(results.some(r=>r.error)) break;
    }
    console.log('Translation warmup', {locale,completed,elapsedMs:Date.now()-started});
    return new Response('OK');
  } catch(error){
    console.error('Translation warmup failed',error instanceof Error?error.message:'Unknown error');
    return new Response('Translation warmup failed',{status:500});
  }
}
