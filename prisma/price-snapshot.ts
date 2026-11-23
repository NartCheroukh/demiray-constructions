import fs from 'node:fs';
import { prisma } from '../lib/prisma';
import { COMPARISON_COLUMNS, SNAPSHOT_COLUMNS, buildSnapshot, compareSnapshots, parseCsv, toCsv } from '../lib/price-snapshot';

// Read-only: writes local CSV files only.
//   npx tsx prisma/price-snapshot.ts --out before.csv
//   npx tsx prisma/price-snapshot.ts --compare before.csv --out report.csv
async function main() {
  const args = process.argv.slice(2);
  const option = (name: string) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const out = option('--out');
  const compare = option('--compare');
  if (!out) throw new Error('Kullanım: --out <dosya.csv> [--compare <önceki.csv>]');

  const [{ branch }] = await prisma.$queryRaw<Array<{ branch: string | null }>>`SELECT current_setting('neon.branch_id', true) AS branch`;
  console.log(`Veritabanı branch kimliği: ${branch ?? 'bilinmiyor (Neon dışı)'}`);
  const snapshot = await buildSnapshot(prisma);

  if (!compare) {
    fs.writeFileSync(out, toCsv(snapshot, SNAPSHOT_COLUMNS));
    console.log(`Anlık görüntü yazıldı: ${snapshot.length} satır (${snapshot.filter((row) => row.type === 'product').length} ürün, ${snapshot.filter((row) => row.type === 'variant').length} varyant).`);
    return;
  }
  const before = parseCsv(fs.readFileSync(compare, 'utf8'));
  const { rows, summary } = compareSnapshots(before, snapshot);
  fs.writeFileSync(out, toCsv(rows, COMPARISON_COLUMNS));
  console.log(`Karşılaştırma raporu yazıldı: ${rows.length} satır.`);
  console.log(JSON.stringify(summary, null, 2));
  const violations = summary.tryChanged + summary.otherChanged + summary.removed + summary.added + summary.eurRemoved + summary.imageCountChanged;
  if (violations) {
    console.error(`UYARI: ${violations} beklenmeyen değişiklik (TRY fiyatı, diğer alanlar, eklenen/silinen kayıt, kaldırılan EUR veya görsel sayısı). Raporu inceleyin.`);
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
