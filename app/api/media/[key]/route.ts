import { NextResponse } from 'next/server';
import { getStorage } from '@/lib/storage';

export const runtime = 'nodejs';

// Serves blob-backed media (Netlify Blobs) through a stable app URL; local dev uses /uploads directly and never hits this route.
export async function GET(_request: Request, { params }: { params: { key: string } }) {
  const storage = getStorage();
  if (!storage.get) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const result = await storage.get(decodeURIComponent(params.key));
  if (!result) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return new NextResponse(new Uint8Array(result.bytes), {
    headers: {
      'Content-Type': result.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
