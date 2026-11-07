import { NextResponse } from 'next/server';
import { isLocale } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const locale = new URL(request.url).searchParams.get('locale');
  if (!isLocale(locale)) return NextResponse.json({ error: 'Desteklenmeyen dil.' }, { status: 400 });
  if (locale === 'tr') return NextResponse.json({});

  try {
    const entries = await prisma.siteTranslation.findMany({
      where: { locale },
      select: { source: true, value: true },
    });
    return NextResponse.json(Object.fromEntries(entries.map(({ source, value }) => [source, value])), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Site translations could not be loaded:', error);
    return NextResponse.json({ error: 'Çeviriler şu anda yüklenemiyor.' }, { status: 503 });
  }
}
