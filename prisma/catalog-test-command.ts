import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { verifyCatalogTestDatabasePair } from '../lib/catalog-test-database';
import {
  createCatalogTestChildEnvironment,
  executeCatalogTestCommand,
  loadCatalogTestConfiguration,
} from '../lib/catalog-test-environment';

async function main() {
  const command = process.argv[2];
  if (command !== 'prepare' && command !== 'integration') {
    throw new Error('Choose exactly one guarded catalog test command: prepare or integration.');
  }
  const config = loadCatalogTestConfiguration(join(process.cwd(), '.env.test'), process.env);
  const isolatedEnvironment = createCatalogTestChildEnvironment(config, process.env);
  const result = await executeCatalogTestCommand(
    config,
    process.env,
    (verified) => verifyCatalogTestDatabasePair(
      verified.databaseUrl,
      verified.directUrl,
      {
        ...(command === 'prepare' ? { emptySchema: true } : {}),
        verificationEnvironment: isolatedEnvironment,
      },
    ),
    () => {
      const tsx = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
      const script = command === 'prepare'
        ? join('prisma', 'prepare-catalog-test.ts')
        : join('prisma', 'run-catalog-tests.ts');
      const child = spawnSync(process.execPath, [tsx, script], {
        cwd: process.cwd(),
        env: isolatedEnvironment,
        stdio: 'inherit',
      });
      if (child.error) throw new Error('Guarded catalog test command could not be started.');
      return child.status ?? 1;
    },
  );
  process.exitCode = result;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Guarded catalog test command refused.');
  process.exitCode = 1;
});
