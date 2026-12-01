import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isLocale, type TranslationMap } from '@/lib/i18n';
import { prisma } from '@/lib/prisma';
import { translateTextWithDeepLService } from '@/lib/translation-service';

export const dynamic = 'force-dynamic';
const DAILY_CHARACTER_LIMIT = 10_000;

const requestSchema = z.object({
  slugs: z.array(z.string().min(1).max(200)).min(1).max(100),
  locale: z.string().refine(isLocale),
}).strict();

const projectCategories = [
  { slug: 'proje-yonetimi', name: 'Proje Yönetimi' },
  { slug: 'mimari-tasarim', name: 'Mimari Tasarım' },
  { slug: 'ic-mimari-tasarim', name: 'İç Mimari Tasarım' },
  { slug: 'maliyet-yonetimi', name: 'Maliyet Yönetimi' },
];

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return NextResponse.json({ error: 'JSON is required.' }, { status: 415 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid categories or locale.' }, { status: 400 });
  const { slugs, locale } = parsed.data;
  if (locale === 'tr') return NextResponse.json({ translations: {}, incomplete: false });

  try {
    const [categories, localeSetting] = await Promise.all([
      prisma.category.findMany({
        where: { slug: { in: slugs }, isActive: true, showInNavigation: true },
        select: { name: true, slug: true },
      }),
      prisma.siteLocale.findUnique({ where: { code: locale }, select: { isActive: true } }),
    ]);
    if (!localeSetting?.isActive) {
      return NextResponse.json({ error: 'Bu dil şu anda etkin değil.' }, { status: 404 });
    }

    const namesBySlug = new Map(categories.map(({ slug, name }) => [slug, name]));
    for (const category of projectCategories) {
      if (slugs.includes(category.slug)) namesBySlug.set(category.slug, category.name);
    }

    const sourceSlugs = new Map<string, string[]>();
    for (const [slug, name] of namesBySlug) {
      sourceSlugs.set(name, [...(sourceSlugs.get(name) ?? []), slug]);
    }

    const translations: TranslationMap = {};
    const knownSlugs = new Set(namesBySlug.keys());
    const missingSlugs = slugs.filter((slug) => !knownSlugs.has(slug));
    const sources = Array.from(sourceSlugs);
    let nextSource = 0;
    async function translateNext() {
      while (nextSource < sources.length && !request.signal.aborted) {
        const [source, relatedSlugs] = sources[nextSource++];
        const result = await translateTextWithDeepLService(
          { source, locale },
          { dailyLimit: DAILY_CHARACTER_LIMIT },
        );
        if (result.value) translations[source] = result.value;
        else {
          missingSlugs.push(...relatedSlugs);
          console.warn('Navigation category translation unavailable:', { locale, slugs: relatedSlugs, reason: result.error });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, sources.length) }, () => translateNext()));

    return NextResponse.json(
      { translations, incomplete: missingSlugs.length > 0, missingSlugs },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Navigation category translations could not be loaded:', error);
    return NextResponse.json({ error: 'Category translations unavailable.' }, { status: 503 });
  }
}
