import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isLocale, type TranslationMap } from '@/lib/i18n';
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
    const product = await prisma.product.findFirst({
      where: { slug, isActive: true },
      select: {
        name: true, description: true, shortDescription: true, customsShippingNote: true, sku: true,
        brand: { select: { name: true } },
        category: { select: { name: true } },
        attributes: { select: { key: true } },
      },
    });
    if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    const { name: productName, sku } = product;
    const sources = Array.from(new Set([
      product.name,
      product.description ?? product.shortDescription,
      product.category?.name,
      product.customsShippingNote,
      ...product.attributes.map((attribute) => attribute.key),
    ].filter((source): source is string => Boolean(source?.trim()))));
    const preserve = [product.sku, product.brand?.name].filter((value): value is string => Boolean(value && value.length <= 200));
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
