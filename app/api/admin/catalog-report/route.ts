import { requireAdmin } from '@/lib/admin-access';
import { buildImportPlan, PLAN_COLUMNS, planToCsvRows } from '@/lib/catalog-plan';
import { RESULT_COLUMNS, runReportRows } from '@/lib/catalog-run';
import { prisma } from '@/lib/prisma';
import { SNAPSHOT_COLUMNS, buildSnapshot, toCsv } from '@/lib/price-snapshot';

export const runtime = 'nodejs';

function csv(body: string, name: string) {
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  await requireAdmin(['SUPER_ADMIN', 'ADMIN']);
  const params = new URL(request.url).searchParams;
  const run = params.get('run');
  const importId = params.get('import');
  if (run) {
    if (!/^[0-9a-f-]{36}$/i.test(run)) return new Response('Geçersiz işlem kimliği', { status: 400 });
    const rows = await runReportRows(prisma, run);
    return rows ? csv(toCsv(rows, RESULT_COLUMNS), 'aktarim-sonuc') : new Response('İşlem bulunamadı', { status: 404 });
  }
  if (importId) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(importId)) return new Response('Geçersiz dosya', { status: 400 });
    return csv(toCsv(planToCsvRows((await buildImportPlan(prisma, importId)).plan), PLAN_COLUMNS), 'aktarim-onizleme');
  }
  return csv(toCsv(await buildSnapshot(prisma), SNAPSHOT_COLUMNS), 'fiyat-durumu');
}
