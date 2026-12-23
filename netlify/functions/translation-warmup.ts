import { warmupSignature } from '../../lib/warmup-auth';

export default async function handler() {
  if (process.env.CONTEXT && process.env.CONTEXT !== 'production') return new Response('Skipped');
  const secret=process.env.NEXTAUTH_SECRET;
  if (!secret || !process.env.DEEPL_API_KEY) {
    console.warn('Translation warmup configuration missing');
    return new Response('Not configured',{status:503});
  }
  const timestamp=String(Date.now());
  const result=await fetch('https://demiraytedarik.com/.netlify/functions/translation-fill-background',{
    method:'POST',redirect:'error',
    headers:{'x-demiray-warmup-time':timestamp,'x-demiray-warmup-signature':warmupSignature(secret,timestamp)},
    signal:AbortSignal.timeout(8_000),
  });
  console.log('Translation background dispatch',result.status);
  return new Response(result.status===202?'Queued':'Not queued',{status:result.status===202?200:502});
}
