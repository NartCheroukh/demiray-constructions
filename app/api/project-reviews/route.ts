import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { allowProjectSubmission, isProjectSchemaUnavailable, reviewSchema } from '@/lib/project-submission';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() ?? request.headers.get('host');
  const origin = request.headers.get('origin');
  try {
    if (!host || !origin || new URL(origin).host !== host) return NextResponse.json({ error: 'İstek doğrulanamadı.' }, { status: 403 });
  } catch {
    return NextResponse.json({ error: 'İstek doğrulanamadı.' }, { status: 403 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > 10_000) {
    return NextResponse.json({ error: 'Yorum boyutu sınırı aşıldı.' }, { status: 413 });
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? request.headers.get('x-real-ip') ?? 'unknown';
  if (!allowProjectSubmission(`review:${ip}`, 5)) return NextResponse.json({ error: 'Çok sayıda yorum gönderildi. Lütfen daha sonra tekrar deneyin.' }, { status: 429 });
  const input = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: 'Puan ve yorum alanlarını kontrol edin.' }, { status: 400 });
  try {
    if (input.data.productId) {
      const product = await prisma.product.findFirst({ where: { id: input.data.productId, isActive: true }, select: { id: true } });
      if (!product) return NextResponse.json({ error: 'Ürün bulunamadı.' }, { status: 404 });
    }
    await prisma.projectReview.create({
      data: {
        categorySlug: input.data.categorySlug ?? null,
        productId: input.data.productId ?? null,
        rating: input.data.rating,
        reviewerName: input.data.reviewerName || null,
        content: input.data.content,
      },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Project review submission failed:', error);
    if (isProjectSchemaUnavailable(error)) {
      return NextResponse.json({ error: 'Yorum sistemi geçici olarak kullanılamıyor. Lütfen daha sonra tekrar deneyin.' }, { status: 503 });
    }
    return NextResponse.json({ error: 'Yorum gönderilemedi. Lütfen tekrar deneyin.' }, { status: 500 });
  }
}
