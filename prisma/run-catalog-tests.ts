import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { connectCatalogTestDatabase } from '../lib/catalog-test-database';

async function main() {
  const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;
  const fixture = process.env.CATALOG_WORKBOOK_FIXTURE;
  if (!databaseUrl) throw new Error('.env.test içinde test bağlantısı tanımlı değil.');
  if (!fixture || !existsSync(fixture)) throw new Error('Gerçek Excel test dosyası bulunamadı.');
  const client = await connectCatalogTestDatabase(databaseUrl);
  await client.$disconnect();
  const runner = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const files = ['catalog-draft-product', 'catalog-bulk', 'catalog-import-staging', 'catalog-run', 'eur-pricing'].map((name) => join('lib', `${name}.integration.test.ts`));
  const result = spawnSync(process.execPath, [runner, '--test', '--test-concurrency=1', ...files], { env: process.env, stdio: 'inherit' });
  if (result.error) throw new Error(`Test süreci başlatılamadı: ${result.error.message}`);
  process.exitCode = result.status ?? 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test ortamı doğrulanamadı.');
  process.exitCode = 1;
});
