// Temporary read-only preflight: verify Neon test-branch identity with the
// existing guard and list databases on the verified test branch. No writes.
import { readFileSync } from 'node:fs';
import { canonicalNeonEndpointHost, verifyNeonTestMetadata } from '../lib/catalog-test-database';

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

async function readNeonApi(path: string, key: string): Promise<unknown> {
  const response = await fetch(`https://console.neon.tech/api/v2/${path}`, {
    headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Neon API request failed (HTTP ${response.status}) for ${path}.`);
  return response.json();
}

type AnyRecord = Record<string, unknown>;

async function main() {
  const env = parseEnvFile('.env.test');
  const project = env.CATALOG_TEST_NEON_PROJECT_ID;
  const testId = env.CATALOG_TEST_NEON_BRANCH_ID;
  const testName = env.CATALOG_TEST_NEON_BRANCH_NAME;
  const productionId = env.CATALOG_PRODUCTION_NEON_BRANCH_ID;
  const productionName = env.CATALOG_PRODUCTION_NEON_BRANCH_NAME;
  const key = env.NEON_API_KEY;
  if (!project || !testId || !testName || !productionId || !productionName || !key) {
    throw new Error('Missing Neon identity keys in .env.test.');
  }
  const pooledUrl = new URL(env.CATALOG_TEST_DATABASE_URL);
  const host = canonicalNeonEndpointHost(pooledUrl.hostname);

  const [testResponse, productionResponse, endpointResponse] = await Promise.all([
    readNeonApi(`projects/${project}/branches/${testId}`, key) as Promise<AnyRecord>,
    readNeonApi(`projects/${project}/branches/${productionId}`, key) as Promise<AnyRecord>,
    readNeonApi(`projects/${project}/endpoints`, key) as Promise<AnyRecord>,
  ]);
  const testBranch = (testResponse as { branch: AnyRecord }).branch;
  const productionBranch = (productionResponse as { branch: AnyRecord }).branch;
  const endpoints = (endpointResponse as { endpoints: AnyRecord[] }).endpoints;

  // Reuse the existing guard exactly; throws on any identity mismatch.
  verifyNeonTestMetadata(
    project, testId, testName, productionId, productionName, host,
    testBranch as never, productionBranch as never, endpoints as never,
  );
  console.log('GUARD OK: project/test-branch/production-branch/endpoint identities verified.');
  console.log('test branch:', testBranch.id, '/', testBranch.name,
    '| default:', testBranch.default, '| primary:', testBranch.primary, '| protected:', testBranch.protected);
  console.log('production branch:', productionBranch.id, '/', productionBranch.name,
    '| default:', productionBranch.default, '| primary:', productionBranch.primary);

  const testEndpoints = endpoints.filter((e) => e.branch_id === testId);
  for (const e of testEndpoints) {
    console.log('test-branch endpoint:', e.host, '| type:', e.type, '| disabled:', e.disabled);
  }

  const databasesResponse = await readNeonApi(`projects/${project}/branches/${testId}/databases`, key) as AnyRecord;
  const databases = (databasesResponse as { databases: AnyRecord[] }).databases;
  console.log('databases on test branch:');
  for (const d of databases) {
    console.log(' -', d.name, '| owner:', d.owner_name);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Preflight failed.');
  process.exitCode = 1;
});
