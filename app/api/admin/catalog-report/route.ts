import { requireAdmin } from '@/lib/admin-access';
import { buildImportPlan, PLAN_COLUMNS, planToCsvRows } from '@/lib/catalog-plan';
import { RESULT_COLUMNS, runReportRows } from '@/lib/catalog-run';
import { createCatalogWorkbook } from '@/lib/catalog-xlsx-export';
import { prisma } from '@/lib/prisma';
import { SNAPSHOT_COLUMNS, buildSnapshot, toSpreadsheetCsv } from '@/lib/price-snapshot';

export const runtime = 'nodejs';

function csv(body: string, name: string) {
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const params = new URL(request.url).searchParams;
  const run = params.get('run');
  const importId = params.get('import');
  const format = params.get('format');
  if (format && format !== 'xlsx' && format !== 'csv') return new Response('Desteklenmeyen dışa aktarma biçimi', { status: 400 });
  if (run) {
    if (!/^[0-9a-f-]{36}$/i.test(run)) return new Response('Geçersiz işlem kimliği', { status: 400 });
    const rows = await runReportRows(prisma, run);
    return rows ? csv(toSpreadsheetCsv(rows, RESULT_COLUMNS), 'aktarim-sonuc') : new Response('İşlem bulunamadı', { status: 404 });
  }
  if (importId) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(importId)) return new Response('Geçersiz dosya', { status: 400 });
    return csv(toSpreadsheetCsv(planToCsvRows((await buildImportPlan(prisma, importId)).plan), PLAN_COLUMNS), 'aktarim-onizleme');
  }
  if (format === 'xlsx') {
    const products = await prisma.product.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        name: true, sku: true, isActive: true, eurSalePrice: true, category: { select: { name: true } },
        variants: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { name: true, sku: true, isActive: true, eurSalePrice: true } },
      },
    });
    const rows = products.flatMap((product) => [
      {
        productName: product.name, category: product.category?.name ?? '', productSku: product.sku,
        variantName: '', variantSku: '', eurPrice: product.eurSalePrice?.toFixed(2) ?? null, active: product.isActive,
      },
      ...product.variants.map((variant) => ({
        productName: product.name, category: product.category?.name ?? '', productSku: '',
        variantName: variant.name, variantSku: variant.sku ?? '', eurPrice: variant.eurSalePrice?.toFixed(2) ?? null, active: variant.isActive,
      })),
    ]);
    const content = await createCatalogWorkbook(rows);
    return new Response(content, { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="catalog-price-export-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      'Cache-Control': 'no-store',
    } });
  }
  return csv(toSpreadsheetCsv(await buildSnapshot(prisma), SNAPSHOT_COLUMNS), 'fiyat-durumu');
}
