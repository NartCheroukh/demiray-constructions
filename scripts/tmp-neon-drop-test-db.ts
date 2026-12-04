// Temporary: drop the partially-prepared disposable *_test database on the
// guard-verified test branch so it can be recreated empty. Never prints secrets.
import { readFileSync } from 'node:fs';

const TARGET_DATABASE = 'demiray_phase5_20261203_test';

function parseEnvFile(path: string) {
  const parsed: Record<string, string> = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    parsed[match[1]] = value;
  }
  return parsed;
}

async function main() {
  if (!/^[a-zA-Z0-9_]+_test$/.test(TARGET_DATABASE)) throw new Error('Refusing to drop a non-_test database.');
  const env = parseEnvFile('.env.test');
  const project = env.CATALOG_TEST_NEON_PROJECT_ID;
  const testId = env.CATALOG_TEST_NEON_BRANCH_ID;
  const key = env.NEON_API_KEY;
  if (!project || !testId || !key) throw new Error('Missing Neon identity keys in .env.test.');
  if (testId === env.CATALOG_PRODUCTION_NEON_BRANCH_ID) throw new Error('Test branch equals production branch; refusing.');
  const response = await fetch(
    `https://console.neon.tech/api/v2/projects/${project}/branches/${testId}/databases/${TARGET_DATABASE}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(20000) },
  );
  if (!response.ok) throw new Error(`Neon API DELETE failed (HTTP ${response.status}).`);
  console.log(`Dropped disposable database ${TARGET_DATABASE} on the test branch.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Drop failed.');
  process.exitCode = 1;
});
