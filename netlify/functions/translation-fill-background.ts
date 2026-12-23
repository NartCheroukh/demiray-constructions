import { randomUUID } from 'node:crypto';
import { prisma } from '../../lib/prisma';
import { collectTranslationSources } from '../../lib/catalog-translation-sources';
import { getBuiltinTranslations, isLocale } from '../../lib/i18n';
import { getDeepLRequestCharacters, getDeepLUsage, hashTranslationSource, isDeepLTargetSupported } from '../../lib/deepl';
import { translateTextWithDeepLService } from '../../lib/translation-service';
import { createTranslationLookup, translationKey } from '../../lib/translation-lookup';
import { validWarmupSignature } from '../../lib/warmup-auth';

const jobKey='demiray:catalog-translation-fill:v1';
const reserve=10_000;
const jobDurationMs=8*60*1000;
type Source=Awaited<ReturnType<typeof collectTranslationSources>>[number];

export const config={background:true} as const;

export default async function handler(request:Request,context?:{deploy?:{context?:string,published?:boolean}}) {
  if(request.method!=='POST' || (process.env.CONTEXT && process.env.CONTEXT!=='production') ||
    (context?.deploy?.context && context.deploy.context!=='production') || context?.deploy?.published===false) return;
  const secret=process.env.NEXTAUTH_SECRET;
  if(!secret || !validWarmupSignature(secret,request.headers.get('x-demiray-warmup-time'),request.headers.get('x-demiray-warmup-signature'))) return;
  if(!process.env.DEEPL_API_KEY) return;
  const started=Date.now(),owner=randomUUID(),leaseUntil=new Date(started+15*60*1000);
  // Global database lease prevents duplicated work from overlapping ticks,
  // retries, manual runs or old deployments. No catalog/sales tables are written.
  try{
    await prisma.translationLock.create({data:{key:jobKey,owner,leaseUntil}});
  }catch(error){
    if(typeof error!=='object'||error===null||!('code' in error)||error.code!=='P2002')throw error;
    const claimed=await prisma.translationLock.updateMany({where:{key:jobKey,leaseUntil:{lte:new Date()}},data:{owner,leaseUntil}});
    if(!claimed.count)return;
  }
  try{
    const freeEndpoint=new URL(process.env.DEEPL_API_URL||'https://api-free.deepl.com/v2').hostname==='api-free.deepl.com';
    // Only accelerate on the API Free host where DeepL enforces a hard quota.
    // Paid endpoints keep the existing shared 10k-character daily budget.
    const dailyLimit=freeEndpoint?100_000:10_000;
    const daily=await prisma.siteSetting.findUnique({where:{key:'deepl-product-budget:'+new Date().toISOString().slice(0,10)},select:{value:true}});
    const dailyUsed=Number(daily?.value??0);
    if(!Number.isFinite(dailyUsed)||dailyUsed>=dailyLimit)return;
    const [sources,settings,usage]=await Promise.all([
      collectTranslationSources(),
      prisma.siteLocale.findMany({where:{isActive:true},select:{code:true},orderBy:{code:'asc'}}),
      getDeepLUsage(),
    ]);
    let available=Math.min(dailyLimit-dailyUsed,usage.charactersRemaining-reserve);
    if(available<=0){console.log('Translation budget or quota exhausted');return;}
    const locales=settings.map(s=>s.code).filter(isLocale).filter(code=>code!=='tr');
    if(!locales.length)return;
    // Rotate starting languages, so a paid-budget cutoff does not starve one.
    const offset=Math.floor(started/300_000)%locales.length;
    const ordered=[...locales.slice(offset),...locales.slice(0,offset)];
    const queues: Array<{locale:typeof ordered[number];items:Source[];completed:number;failed:number}>=[];
    for(const locale of ordered){
      const builtin=createTranslationLookup(getBuiltinTranslations(locale));
      const rows=await prisma.siteTranslation.findMany({where:{locale},select:{source:true,value:true,sourceHash:true,isManual:true,provider:true}});
      const bySource=new Map(rows.map(row=>[row.source,row]));
      const missing=sources.filter(item=>{
        const row=bySource.get(item.source);
        if(row?.isManual)return false;
        const curated=builtin(item.source);
        if(curated && translationKey(curated)!==translationKey(item.source))return false;
        return !row||!row.value.trim()||row.sourceHash!==hashTranslationSource(item.source)||
          (item.retryUntranslatedProductName&&row.provider==='DEEPL'&&translationKey(row.value)===translationKey(item.source));
      });
      const unresolved=sources.filter(item=>{
        const row=bySource.get(item.source);
        return item.retryUntranslatedProductName&&row?.provider==='DEEPL_PRODUCT_NAME'&&translationKey(row.value)===translationKey(item.source)&&
          translationKey(builtin(item.source)??item.source)===translationKey(item.source);
      });
      console.log('Translation coverage',{locale,total:sources.length,missing:missing.length,namesMissing:missing.filter(item=>item.retryUntranslatedProductName).length,retryNeedsReview:unresolved.length,manualStale:sources.filter(s=>{const row=bySource.get(s.source);return row?.isManual&&(!row.value.trim()||row.sourceHash!==hashTranslationSource(s.source));}).length});
      if(!missing.length)continue;
      if(!await isDeepLTargetSupported(locale)){console.warn('Translation target unsupported',locale);continue;}
      // All languages get product/variant names before the long descriptions.
      queues.push({locale,items:missing.sort((a,b)=>Number(Boolean(b.retryUntranslatedProductName))-Number(Boolean(a.retryUntranslatedProductName))),completed:0,failed:0});
    }
    let progress=true;
    while(progress&&available>0&&Date.now()-started<jobDurationMs){
      progress=false;
      for(const queue of queues){
        if(Date.now()-started>=jobDurationMs||available<=0)break;
        const batch: Source[]=[];
        while(queue.items.length&&batch.length<20){
          const item=queue.items.shift()!;
          const size=getDeepLRequestCharacters(item.source,item.preserve);
          if(size>available)continue;
          available-=size;
          batch.push(item);
        }
        if(!batch.length)continue;
        progress=true;
        const results=await Promise.all(batch.map(item=>translateTextWithDeepLService(
          {source:item.source,locale:queue.locale,preserve:item.preserve},
          {dailyLimit,retryUntranslatedProductName:item.retryUntranslatedProductName},
        )));
        queue.completed+=results.filter(result=>result.value).length;
        queue.failed+=results.filter(result=>result.error).length;
        console.log('Translation batch',{locale:queue.locale,completed:queue.completed,failed:queue.failed,remaining:queue.items.length});
        if(results.every(result=>result.error))queue.items.length=0;
      }
    }
    console.log('Translation fill finished',{elapsedMs:Date.now()-started,locales:queues.map(({locale,completed,failed,items})=>({locale,completed,failed,remaining:items.length}))});
  }catch(error){
    console.error('Translation fill failed',error instanceof Error?error.message:'Unknown error');
  }finally{
    await prisma.translationLock.deleteMany({where:{key:jobKey,owner}});
  }
}
