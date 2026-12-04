import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { verifyCatalogTestDatabasePair } from '../lib/catalog-test-database';
import {
  createCatalogTestChildEnvironment,
  loadCatalogTestConfiguration,
} from '../lib/catalog-test-environment';

async function main() {
  const config = loadCatalogTestConfiguration(join(process.cwd(), '.env.test'), process.env);
  const fixture = config.workbookFixture;
  if (!fixture || !existsSync(fixture)) throw new Error('Gerçek Excel test dosyası bulunamadı.');
  await verifyCatalogTestDatabasePair(config.databaseUrl, config.directUrl);
  const runner = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const files = ['catalog-draft-product', 'catalog-bulk', 'catalog-import-staging', 'catalog-run', 'eur-pricing'].map((name) => join('lib', `${name}.integration.test.ts`));
  const result = spawnSync(process.execPath, [runner, '--test', '--test-concurrency=1', ...files], {
    env: createCatalogTestChildEnvironment(config, process.env),
    stdio: 'inherit',
  });
  if (result.error) throw new Error('Catalog integration test process could not be started.');
  process.exitCode = result.status ?? 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Test ortamı doğrulanamadı.');
  process.exitCode = 1;
});
