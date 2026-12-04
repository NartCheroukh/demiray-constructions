import { copyFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  cleanupCatalogTestMigrationFixture,
  seedCatalogTestMigrationFixture,
  validateTestDatabaseUrl,
  verifyCatalogTestDatabasePair,
} from '../lib/catalog-test-database';
import {
  createCatalogTestChildEnvironment,
  loadCatalogTestConfiguration,
} from '../lib/catalog-test-environment';

const initialMigrations = ['0_init', '1_product_sort_order'];

function sleepMilliseconds(duration: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, duration);
}

function runMigrations(schemaPath: string, childEnvironment: NodeJS.ProcessEnv) {
  const prismaCli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
  const maximumAttempts = 8;
  for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
    const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', schemaPath], {
      env: childEnvironment,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    if (!result.error && result.status === 0) return;
    const output = [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n')
      .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[redacted database URL]');
    // Neon can briefly keep an orphaned server-side session from the previous
    // migrate step, which still holds Prisma's advisory lock (P1002). The lock
    // request makes no schema changes, so retrying after a delay is safe.
    if (attempt < maximumAttempts && /P1002|advisory lock/i.test(output)) {
      console.warn(`prisma migrate deploy advisory lock busy (attempt ${attempt}/${maximumAttempts}); retrying...`);
      sleepMilliseconds(15000);
      continue;
    }
    throw new Error(output || 'Test şeması migration history üzerinden oluşturulamadı.');
  }
}

function createInitialMigrationDirectory() {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), 'demiray-catalog-test-migrations-'));
  try {
    const migrationDirectory = join(temporaryDirectory, 'migrations');
    mkdirSync(migrationDirectory);
    copyFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), join(temporaryDirectory, 'schema.prisma'));
    copyFileSync(join(process.cwd(), 'prisma', 'migrations', 'migration_lock.toml'), join(migrationDirectory, 'migration_lock.toml'));
    for (const migrationName of initialMigrations) {
      const source = join(process.cwd(), 'prisma', 'migrations', migrationName);
      const destination = join(migrationDirectory, migrationName);
      mkdirSync(destination);
      copyFileSync(join(source, 'migration.sql'), join(destination, 'migration.sql'));
    }
    return { temporaryDirectory, schemaPath: join(temporaryDirectory, 'schema.prisma') };
  } catch (error) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  const config = loadCatalogTestConfiguration(join(process.cwd(), '.env.test'), process.env);
  const databaseUrl = config.databaseUrl;
  const directUrl = config.directUrl;
  if (validateTestDatabaseUrl(databaseUrl).local) throw new Error('Bu hazırlık komutu yalnızca doğrulanmış Neon test dalı içindir.');
  const childEnvironment = createCatalogTestChildEnvironment(config, process.env);
  await verifyCatalogTestDatabasePair(databaseUrl, directUrl, { emptySchema: true });
  const { temporaryDirectory, schemaPath } = createInitialMigrationDirectory();
  try {
    runMigrations(schemaPath, childEnvironment);
    await seedCatalogTestMigrationFixture(databaseUrl);
    runMigrations(join(process.cwd(), 'prisma', 'schema.prisma'), childEnvironment);
    await cleanupCatalogTestMigrationFixture(databaseUrl);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
  await verifyCatalogTestDatabasePair(databaseUrl, directUrl);
  console.log('Doğrulanmış boş test veritabanına repository migration history uygulandı; geçici migration fixture verileri temizlendi.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test ortamı hazırlanamadı.');
  process.exitCode = 1;
});
