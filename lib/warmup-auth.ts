import { createHmac, timingSafeEqual } from 'node:crypto';

export function warmupSignature(secret: string, timestamp: string) {
  return createHmac('sha256',secret).update('demiray-translation-fill-v1\0'+timestamp).digest('hex');
}

export function validWarmupSignature(secret: string, timestamp: string|null, signature: string|null, now=Date.now()) {
  if (!timestamp || !signature || !/^\d{13}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(now-Number(timestamp))>60_000) return false;
  return timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(warmupSignature(secret,timestamp),'hex'));
}
