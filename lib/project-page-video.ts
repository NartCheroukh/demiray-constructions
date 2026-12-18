import { z } from 'zod';

export function youtubeEmbedUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;

  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be' && parts.length === 1) {
    id = parts[0];
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else if (parts.length === 2 && ['embed', 'shorts', 'live'].includes(parts[0])) id = parts[1];
  } else if (host === 'www.youtube-nocookie.com' && parts.length === 2 && parts[0] === 'embed') {
    id = parts[1];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

export const costPlanVideoSchema = z.object({
  videoUrl: z.string().trim().max(2048).refine((value) => !value || youtubeEmbedUrl(value) !== null),
  videoEnabled: z.enum(['true', 'false']),
}).refine(({ videoUrl, videoEnabled }) => videoEnabled !== 'true' || Boolean(videoUrl));

export function costPlanVideoEmbedUrl(enabled: boolean, url: string): string | null {
  return enabled ? youtubeEmbedUrl(url) : null;
}
