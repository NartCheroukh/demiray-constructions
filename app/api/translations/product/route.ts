import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getBuiltinTranslations, isLocale, type TranslationMap } from '@/lib/i18n';
import { hashTranslationSource } from '@/lib/deepl';
import { prisma } from '@/lib/prisma';
import { translateTextWithDeepLService } from '@/lib/translation-service';

export const dynamic = 'force-dynamic';
const DAILY_CHARACTER_LIMIT = 10_000;

const requestSchema = z.object({
  slug: z.string().min(1).max(200),
  locale: z.string().refine(isLocale),
}).strict();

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
  if (!parsed.success) return NextResponse.json({ error: 'Invalid product or locale.' }, { status: 400 });
  const { slug, locale } = parsed.data;
  if (locale === 'tr') return NextResponse.json({ translations: {}, incomplete: false });

  try {
    const [product, localeSetting] = await Promise.all([
      prisma.product.findFirst({
        where: { slug, isActive: true },
        select: {
          name: true, description: true, shortDescription: true, customsShippingNote: true, sku: true, variantType: true,
          brand: { select: { name: true } },
          category: { select: { name: true } },
          attributes: { select: { key: true } },
          variants: { where: { isActive: true }, select: { name: true, sku: true } },
        },
      }),
      prisma.siteLocale.findUnique({ where: { code: locale }, select: { isActive: true } }),
    ]);
    if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    if (!localeSetting?.isActive) {
      return NextResponse.json({ error: 'Bu dil şu anda etkin değil.' }, { status: 404 });
    }
    const { name: productName, sku } = product;
    const builtin = getBuiltinTranslations(locale);
    const variantSources = [product.variantType, ...product.variants
      .filter((variant) => variant.name !== variant.sku && variant.name !== product.sku && /\p{L}{2}/u.test(variant.name) && !/\d/u.test(variant.name))
      .map((variant) => variant.name)]
      .filter((source): source is string => typeof source === 'string' && Boolean(source.trim()) && !builtin[source]);
    const sources = Array.from(new Set([
      product.name,
      product.description ?? product.shortDescription,
      product.category?.name,
      product.customsShippingNote,
      ...product.attributes.map((attribute) => attribute.key),
      ...variantSources,
    ].filter((source): source is string => Boolean(source?.trim()))));
    const preserve = [product.sku, product.brand?.name].filter((value): value is string => Boolean(value && value.length <= 200));
    // One batched read resolves every already-translated source; only missing or
    // retry-worthy sources go through the per-source translation service.
    const cachedRows = await prisma.siteTranslation.findMany({
      where: { locale, source: { in: sources } },
      select: { source: true, value: true, sourceHash: true, isManual: true, provider: true },
    });
    const cachedBySource = new Map(cachedRows.map((row) => [row.source, row]));
    const translations: TranslationMap = {};
    let incomplete = false;
    let nextSource = 0;
    async function translateNext() {
      while (nextSource < sources.length && !request.signal.aborted) {
        const source = sources[nextSource++];
        if (source.length > 4000) {
          incomplete = true;
          continue;
        }
        const nameIsSku = source === productName && source.trim() === sku.trim()
          && /\s/u.test(source) && !/\d/u.test(source);
        const cached = cachedBySource.get(source);
        if (cached) {
          const hashMatches = cached.sourceHash === hashTranslationSource(source);
          if (cached.isManual) {
            if (hashMatches && cached.value.trim()) translations[source] = cached.value;
            else {
              incomplete = true;
              console.warn('Product translation unavailable: manuel çevirinin kaynak sürümü geçerli değil.');
            }
            continue;
          }
          const needsProductNameRetry = nameIsSku && cached.provider === 'DEEPL' && cached.value === source;
          if (hashMatches && cached.value.trim() && !needsProductNameRetry) {
            translations[source] = cached.value;
            continue;
          }
        }
        const termsToPreserve = nameIsSku ? preserve.filter((term) => term !== sku) : preserve;
        const result = await translateTextWithDeepLService(
          { source, locale, preserve: termsToPreserve },
          { dailyLimit: DAILY_CHARACTER_LIMIT, retryUntranslatedProductName: nameIsSku },
        );
        if (result.value) translations[source] = result.value;
        else {
          incomplete = true;
          console.warn('Product translation unavailable:', result.error);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, sources.length) }, () => translateNext()));
    return NextResponse.json({ translations, incomplete }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Product translation request failed:', error);
    return NextResponse.json({ error: 'Product translations unavailable.' }, { status: 503 });
  }
}
