import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  await requireAdmin();
  const proforma = await prisma.proforma.findUnique({
    where: { id: params.id },
    select: { number: true, pdfBytes: true },
  });
  if (!proforma) return NextResponse.json({ error: 'Proforma bulunamadı.' }, { status: 404 });

  const disposition = new URL(request.url).searchParams.get('download') === '1' ? 'attachment' : 'inline';
  return new Response(new Uint8Array(proforma.pdfBytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${proforma.number}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
