import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-access';
import { CatalogWorkbookError, MAX_WORKBOOK_BYTES, readCatalogWorkbook } from '@/lib/catalog-workbook';
import { matchCatalogRows } from '@/lib/catalog-match';
import { stageCatalogImport } from '@/lib/catalog-import-staging';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

async function readLimitedBody(request: Request) {
  if (!request.body) throw new CatalogWorkbookError('Dosya içermeyen istek.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_WORKBOOK_BYTES + 65536) {
      await reader.cancel();
      throw new CatalogWorkbookError('Dosya boyutu 5 MB sınırını aşıyor.');
    }
    chunks.push(value);
  }
  return Uint8Array.from(Buffer.concat(chunks));
}

export async function POST(request: Request) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const length = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_WORKBOOK_BYTES + 65536) {
    return NextResponse.json({ error: 'İstek boyutu geçersiz veya dosya 5 MB sınırını aşıyor.' }, { status: 413 });
  }
  try {
    const body = await readLimitedBody(request);
    const form = await new Request(request.url, { method: 'POST', headers: request.headers, body }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string' || !file.name.toLowerCase().endsWith('.xlsx') || file.size > MAX_WORKBOOK_BYTES) {
      return NextResponse.json({ error: 'En fazla 5 MB boyutunda bir .xlsx dosyası seçin.' }, { status: 400 });
    }
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const rows = await readCatalogWorkbook(fileBuffer);
    const products = await prisma.product.findMany({
      take: 50001,
      select: {
        id: true, name: true, sku: true, regularPrice: true, salePrice: true, currencyCode: true, eurSalePrice: true,
        category: { select: { name: true, parent: { select: { name: true } } } },
        brand: { select: { name: true } },
        variants: { select: { id: true, name: true, sku: true, price: true, salePrice: true, eurSalePrice: true } },
      },
    });
    if (products.length > 50000) throw new CatalogWorkbookError('Katalog güvenli önizleme sınırını aşıyor.');
    const result = matchCatalogRows(rows, products);
    const batch = await stageCatalogImport(prisma, { file: fileBuffer, fileName: file.name, actorId: actor.id, rows: result });
    return NextResponse.json({ rows: result, batch }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof CatalogWorkbookError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Catalog workbook preview failed:', error);
    return NextResponse.json({ error: 'Önizleme oluşturulamadı. Sunucu kayıtlarını kontrol edin.' }, { status: 500 });
  }
}
