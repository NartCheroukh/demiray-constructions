import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-access';
import { CatalogMappingRequiredError, CatalogWorkbookError, MAX_WORKBOOK_BYTES, readCatalogWorkbook } from '@/lib/catalog-workbook';
import { matchCatalogRows } from '@/lib/catalog-match';
import { stageCatalogImport } from '@/lib/catalog-import-staging';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

const columnsSchema = z.object({
  category: z.number().int().min(1).max(256).optional(), generalName: z.number().int().min(1).max(256).optional(),
  sku: z.number().int().min(1).max(256).optional(), name: z.number().int().min(1).max(256).optional(),
  variant: z.number().int().min(1).max(256).optional(), brand: z.number().int().min(1).max(256).optional(), unit: z.number().int().min(1).max(256).optional(),
  tryPrice: z.number().int().min(1).max(256).optional(), conversion: z.number().int().min(1).max(256).optional(),
  price: z.number().int().min(1).max(256).optional(),
}).strict();
const mappingSchema = z.array(z.object({ sheet: z.string().min(1).max(31), headerRow: z.number().int().min(1).max(10000), columns: columnsSchema, skip: z.boolean().optional() }).strict()).max(50);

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
      throw new CatalogWorkbookError('Dosya boyutu 4 MB sınırını aşıyor; dosyayı daha küçük parçalara ayırın.');
    }
    chunks.push(value);
  }
  return Uint8Array.from(Buffer.concat(chunks));
}

export async function POST(request: Request) {
  const actor = await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const length = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_WORKBOOK_BYTES + 65536) {
    return NextResponse.json({ error: 'İstek boyutu geçersiz veya dosya 4 MB sınırını aşıyor; dosyayı daha küçük parçalara ayırın.' }, { status: 413 });
  }
  try {
    const body = await readLimitedBody(request);
    const form = await new Request(request.url, { method: 'POST', headers: request.headers, body }).formData();
    const file = form.get('file');
    const format = file && typeof file !== 'string' ? /\.(xlsx|xlsm|xls|csv)$/i.exec(file.name)?.[1].toLowerCase() : undefined;
    if (!file || typeof file === 'string' || (format !== 'xlsx' && format !== 'xlsm' && format !== 'xls' && format !== 'csv') || file.size > MAX_WORKBOOK_BYTES) {
      return NextResponse.json({ error: 'En fazla 4 MB boyutunda XLS, XLSX, XLSM veya CSV seçin.' }, { status: 400 });
    }
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const rawMappings = form.get('mappings');
    let mappings: z.infer<typeof mappingSchema> = [];
    if (rawMappings !== null) {
      if (typeof rawMappings !== 'string' || rawMappings.length > 20000) return NextResponse.json({ error: 'Sütun eşleştirmesi geçersiz.' }, { status: 400 });
      let decoded: unknown;
      try { decoded = JSON.parse(rawMappings); } catch { return NextResponse.json({ error: 'Sütun eşleştirmesi okunamadı.' }, { status: 400 }); }
      const parsed = mappingSchema.safeParse(decoded);
      if (!parsed.success || new Set(parsed.data.map((item) => item.sheet)).size !== parsed.data.length) return NextResponse.json({ error: 'Sütun eşleştirmesi geçersiz.' }, { status: 400 });
      mappings = parsed.data;
    }
    const rows = await readCatalogWorkbook(fileBuffer, mappings, format);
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
    return NextResponse.json({ rows: result, batch, skippedSheets: mappings.filter((mapping) => mapping.skip).map((mapping) => mapping.sheet) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof CatalogMappingRequiredError) {
      return NextResponse.json({ error: error.message, mappingRequired: error.sheets }, { status: 422 });
    }
    if (error instanceof CatalogWorkbookError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Catalog workbook preview failed:', error);
    return NextResponse.json({ error: 'Önizleme oluşturulamadı. Sunucu kayıtlarını kontrol edin.' }, { status: 500 });
  }
}
