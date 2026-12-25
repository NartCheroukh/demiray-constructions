import { NextResponse } from 'next/server';
import { getStorage } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  let storage: ReturnType<typeof getStorage>;
  try {
    storage = getStorage();
  } catch (error) {
    console.error('Media storage configuration failed:', error);
    return NextResponse.json({ error: 'Media storage is unavailable.' }, { status: 503 });
  }

  if (!storage.get) {
    console.error('Media storage adapter cannot read media:', params.key);
    return NextResponse.json({ error: 'Media storage is unavailable.' }, { status: 503 });
  }

  let result: Awaited<ReturnType<NonNullable<typeof storage.get>>>;
  try {
    result = await storage.get(params.key);
  } catch (error) {
    console.error('Media storage read failed:', params.key, error);
    return NextResponse.json({ error: 'Media could not be loaded.' }, { status: 502 });
  }

  if (!result) {
    console.error('Media blob not found:', params.key);
    return NextResponse.json({ error: 'Media not found.' }, { status: 404 });
  }

  const isWebp = result.bytes.length >= 12
    && result.bytes.toString('ascii', 0, 4) === 'RIFF'
    && result.bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!isWebp) {
    console.error('Stored media is not a valid WEBP image:', params.key);
    return NextResponse.json({ error: 'Stored media is invalid.' }, { status: 502 });
  }

  let bytes = result.bytes;
  if (new URL(_request.url).searchParams.get('view') === 'card') {
    try {
      const { default: sharp } = await import('sharp');
      const thumb = await sharp(bytes).resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80, effort: 2 }).toBuffer();
      if (thumb.length < bytes.length) bytes = thumb;
    } catch { /* The validated original remains available. */ }
  }
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'image/webp',
      'Netlify-CDN-Cache-Control': 'public, s-maxage=31536000, durable',
      'Netlify-Vary': 'query=view',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
