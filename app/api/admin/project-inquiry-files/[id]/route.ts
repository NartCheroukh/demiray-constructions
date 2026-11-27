import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { getStorage } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  await requireAdmin();
  const attachment = await prisma.projectInquiryAttachment.findUnique({ where: { id: params.id } });
  if (!attachment) return NextResponse.json({ error: 'Dosya bulunamadı.' }, { status: 404 });
  const file = await getStorage().getPrivate(attachment.storageKey);
  if (!file) return NextResponse.json({ error: 'Dosya bulunamadı.' }, { status: 404 });
  const encodedName = encodeURIComponent(attachment.fileName);
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: {
      'Content-Type': attachment.contentType,
      'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${encodedName}`,
      'Content-Length': String(attachment.fileSize),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
