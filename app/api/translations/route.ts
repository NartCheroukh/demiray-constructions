import { NextResponse } from 'next/server';
import { isLocale } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';
import { getStoredTranslations } from '@/lib/site-translations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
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
    const translations = await getStoredTranslations(locale);
    return NextResponse.json(translations, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Site translations could not be loaded:', error);
    return NextResponse.json({ error: 'Çeviriler şu anda yüklenemiyor.' }, { status: 503 });
  }
}
