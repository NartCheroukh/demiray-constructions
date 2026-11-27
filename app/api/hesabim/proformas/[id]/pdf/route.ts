import { requireCustomer } from '@/lib/customer-access';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await requireCustomer();
  const proforma = await prisma.proforma.findFirst({
    where: { id: params.id, order: { userId: user.id } },
    select: { number: true, pdfBytes: true },
  });
  if (!proforma) return new Response('Proforma bulunamadı.', { status: 404 });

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
