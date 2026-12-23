import { NextResponse } from 'next/server';
import { isLocale } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';
import { getSiteTranslationsWithVersion } from '@/lib/site-translations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const started = performance.now();
  const locale = new URL(request.url).searchParams.get('locale');
  if (!isLocale(locale)) return NextResponse.json({ error: 'Desteklenmeyen dil.' }, { status: 400 });
  if (locale === 'tr') return NextResponse.json({});

  try {
    const localeSetting = await prisma.siteLocale.findUnique({
      where: { code: locale },
      select: { isActive: true },
    });
    if (!localeSetting?.isActive) {
      return NextResponse.json({ error: 'Bu dil şu anda etkin değil.' }, { status: 404 });
    }
    const { values, version } = await getSiteTranslationsWithVersion(locale);
    const etag = `"${version}"`;
    // no-cache (not no-store): browsers may keep the payload but must revalidate,
    // so published translation changes still invalidate via the ETag.
    const headers = { 'Cache-Control': 'private, max-age=30, must-revalidate', ETag: etag, 'Server-Timing': `translations;dur=${Math.round(performance.now() - started)}` };
    if (request.headers.get('if-none-match') === etag) {
      return new NextResponse(null, { status: 304, headers });
    }
    return NextResponse.json(values, { headers });
  } catch (error) {
    console.error('Site translations could not be loaded:', error);
    return NextResponse.json({ error: 'Çeviriler şu anda yüklenemiyor.' }, { status: 503 });
  }
}
