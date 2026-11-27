import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { connectCatalogTestDatabase, validateTestDatabaseUrl } from '../lib/catalog-test-database';

async function main() {
  const databaseUrl = process.env.CATALOG_TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('.env.test içinde test bağlantısı tanımlı değil.');
  if (validateTestDatabaseUrl(databaseUrl).local) throw new Error('Bu hazırlık komutu yalnızca doğrulanmış Neon test dalı içindir.');
  const client = await connectCatalogTestDatabase(databaseUrl, { emptySchema: true });
  await client.$disconnect();
  const prismaCli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
  const result = spawnSync(process.execPath, [prismaCli, 'db', 'push', '--skip-generate'], {
    env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl },
    encoding: 'utf8',
  });
  if (result.error || result.status !== 0) throw new Error('Test şeması oluşturulamadı. Prisma bağlantısını ve boş test veritabanı yetkilerini kontrol edin.');
  const verified = await connectCatalogTestDatabase(databaseUrl);
  await verified.$disconnect();
  console.log('Doğrulanmış boş test veritabanında Prisma test şeması oluşturuldu.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test ortamı hazırlanamadı.');
  process.exitCode = 1;
});
