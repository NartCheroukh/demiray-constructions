// Temporary: create a fresh empty disposable database on the already guard-verified
// non-default Neon test branch, then complete .env.test with the pooled/direct pair.
// Never prints credentials.
import { readFileSync, writeFileSync } from 'node:fs';
import { canonicalNeonEndpointHost, validateTestDatabaseUrl, verifyNeonTestMetadata } from '../lib/catalog-test-database';

const NEW_DATABASE = 'demiray_phase5_20261203_test';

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

async function neonApi(path: string, key: string, init?: { method?: string; body?: unknown }): Promise<unknown> {
  const response = await fetch(`https://console.neon.tech/api/v2/${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Neon API ${init?.method ?? 'GET'} ${path} failed (HTTP ${response.status}).`);
  return response.json();
}

type AnyRecord = Record<string, unknown>;

async function main() {
  if (!/^[a-zA-Z0-9_]+_test$/.test(NEW_DATABASE)) throw new Error('New database name must match the guard pattern.');
  const envPath = '.env.test';
  const env = parseEnvFile(envPath);
  const project = env.CATALOG_TEST_NEON_PROJECT_ID;
  const testId = env.CATALOG_TEST_NEON_BRANCH_ID;
  const key = env.NEON_API_KEY;
  if (!project || !testId || !key || !env.CATALOG_TEST_DATABASE_URL) throw new Error('Missing required .env.test values.');

  // Re-verify branch/endpoint identity with the existing guard before any write.
  const [testResponse, productionResponse, endpointResponse] = await Promise.all([
    neonApi(`projects/${project}/branches/${testId}`, key) as Promise<AnyRecord>,
    neonApi(`projects/${project}/branches/${env.CATALOG_PRODUCTION_NEON_BRANCH_ID}`, key) as Promise<AnyRecord>,
    neonApi(`projects/${project}/endpoints`, key) as Promise<AnyRecord>,
  ]);
  const oldPooled = new URL(env.CATALOG_TEST_DATABASE_URL);
  verifyNeonTestMetadata(
    project, testId, env.CATALOG_TEST_NEON_BRANCH_NAME,
    env.CATALOG_PRODUCTION_NEON_BRANCH_ID, env.CATALOG_PRODUCTION_NEON_BRANCH_NAME,
    canonicalNeonEndpointHost(oldPooled.hostname),
    (testResponse as { branch: never }).branch,
    (productionResponse as { branch: never }).branch,
    (endpointResponse as { endpoints: never[] }).endpoints,
  );
  console.log('GUARD OK: identities re-verified before creation.');

  const owner = decodeURIComponent(oldPooled.username);
  const rolesResponse = await neonApi(`projects/${project}/branches/${testId}/roles`, key) as { roles: Array<{ name: string }> };
  if (!rolesResponse.roles.some((role) => role.name === owner)) {
    throw new Error('Configured connection role does not exist on the test branch.');
  }

  const databasesResponse = await neonApi(`projects/${project}/branches/${testId}/databases`, key) as { databases: Array<{ name: string }> };
  if (databasesResponse.databases.some((database) => database.name === NEW_DATABASE)) {
    console.log(`Database ${NEW_DATABASE} already exists on the test branch; reusing it.`);
  } else {
    await neonApi(`projects/${project}/branches/${testId}/databases`, key, {
      method: 'POST',
      body: { database: { name: NEW_DATABASE, owner_name: owner } },
    });
    console.log(`Created empty disposable database ${NEW_DATABASE} on the verified test branch.`);
  }

  // Build the new pooled/direct URL pair from the existing authorized credentials.
  const directHost = canonicalNeonEndpointHost(oldPooled.hostname);
  const makeUrl = (host: string) => {
    const url = new URL(env.CATALOG_TEST_DATABASE_URL);
    url.hostname = host;
    url.pathname = `/${NEW_DATABASE}`;
    return url.toString();
  };
  const pooledUrl = makeUrl(oldPooled.hostname);
  const directUrl = makeUrl(directHost);
  validateTestDatabaseUrl(pooledUrl);
  validateTestDatabaseUrl(directUrl);

  // Rewrite .env.test in place: update the two database keys, add the direct URL.
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  const output: string[] = [];
  let directWritten = false;
  for (const line of lines) {
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    const lineKey = match?.[1];
    if (lineKey === 'CATALOG_TEST_DATABASE_URL') {
      output.push(`CATALOG_TEST_DATABASE_URL=${pooledUrl}`);
      output.push(`CATALOG_TEST_DIRECT_URL=${directUrl}`);
      directWritten = true;
    } else if (lineKey === 'CATALOG_TEST_DIRECT_URL') {
      if (!directWritten) { output.push(`CATALOG_TEST_DIRECT_URL=${directUrl}`); directWritten = true; }
    } else if (lineKey === 'CATALOG_TEST_NEON_DATABASE_NAME') {
      output.push(`CATALOG_TEST_NEON_DATABASE_NAME=${NEW_DATABASE}`);
    } else {
      output.push(line);
    }
  }
  if (!directWritten) throw new Error('CATALOG_TEST_DATABASE_URL line not found in .env.test.');
  writeFileSync(envPath, output.join('\n'), 'utf8');
  console.log('.env.test updated: pooled + direct URLs and database name now target', NEW_DATABASE);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Setup failed.');
  process.exitCode = 1;
});
