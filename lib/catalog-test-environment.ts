import { readFileSync } from 'node:fs';
import { validateTestDatabaseUrl } from './catalog-test-database';

export type CatalogTestConfiguration = {
  databaseUrl: string;
  directUrl: string;
  databaseName: string;
  projectId?: string;
  testBranchId?: string;
  testBranchName?: string;
  productionBranchId?: string;
  productionBranchName?: string;
  neonApiKey?: string;
  workbookFixture?: string;
};

type Environment = Record<string, string | undefined>;

const requiredKeys = [
  'CATALOG_TEST_DATABASE_URL',
  'CATALOG_TEST_DIRECT_URL',
  'CATALOG_TEST_NEON_DATABASE_NAME',
] as const;

export class CatalogTestEnvironmentError extends Error {}

function requiredValue(values: Environment, key: string) {
  const value = values[key];
  if (!value) throw new CatalogTestEnvironmentError(`Missing required .env.test key: ${key}.`);
  return value;
}

function parseEnvironmentFile(contents: string) {
  const parsed: Environment = {};
  for (const [index, rawLine] of contents.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) throw new CatalogTestEnvironmentError(`Invalid .env.test entry at line ${index + 1}.`);
    const [, key, rawValue] = match;
    if (key in parsed) throw new CatalogTestEnvironmentError(`Duplicate .env.test key: ${key}.`);
    let value = rawValue.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    parsed[key] = value;
  }
  return parsed;
}

function assertNoConflictingDatabaseUrls(config: CatalogTestConfiguration, inherited: Environment) {
  for (const [key, expected] of [
    ['DATABASE_URL', config.databaseUrl],
    ['DIRECT_URL', config.directUrl],
  ] as const) {
    const inheritedValue = inherited[key];
    if (inheritedValue && inheritedValue !== expected) {
      throw new CatalogTestEnvironmentError(`Conflicting inherited ${key}; refusing to run a database test command.`);
    }
  }
}

export function resolveCatalogTestConfiguration(contents: string, inherited: Environment): CatalogTestConfiguration {
  const file = parseEnvironmentFile(contents);
  if ('DATABASE_URL' in file || 'DIRECT_URL' in file) {
    throw new CatalogTestEnvironmentError('.env.test must use CATALOG_TEST_DATABASE_URL and CATALOG_TEST_DIRECT_URL only.');
  }
  const values: Environment = { ...file };
  for (const key of requiredKeys) {
    requiredValue(values, key);
  }

  const databaseUrl = requiredValue(values, 'CATALOG_TEST_DATABASE_URL');
  const directUrl = requiredValue(values, 'CATALOG_TEST_DIRECT_URL');
  const expectedDatabase = requiredValue(values, 'CATALOG_TEST_NEON_DATABASE_NAME');
  let database: ReturnType<typeof validateTestDatabaseUrl>;
  let direct: ReturnType<typeof validateTestDatabaseUrl>;
  try {
    database = validateTestDatabaseUrl(databaseUrl);
    direct = validateTestDatabaseUrl(directUrl);
  } catch {
    throw new CatalogTestEnvironmentError('Test URLs must be valid dedicated local or verified Neon PostgreSQL URLs.');
  }
  if (!/^[a-zA-Z0-9_]+_test$/.test(expectedDatabase) ||
    database.url.pathname !== `/${expectedDatabase}` || direct.url.pathname !== `/${expectedDatabase}`) {
    throw new CatalogTestEnvironmentError('Both test URLs must identify the configured dedicated _test database.');
  }

  let neonConfiguration: Pick<CatalogTestConfiguration, 'projectId' | 'testBranchId' | 'testBranchName' | 'productionBranchId' | 'productionBranchName' | 'neonApiKey'> = {};
  if (!database.local) {
    const remoteConfiguration = {
      projectId: requiredValue(values, 'CATALOG_TEST_NEON_PROJECT_ID'),
      testBranchId: requiredValue(values, 'CATALOG_TEST_NEON_BRANCH_ID'),
      testBranchName: requiredValue(values, 'CATALOG_TEST_NEON_BRANCH_NAME'),
      productionBranchId: requiredValue(values, 'CATALOG_PRODUCTION_NEON_BRANCH_ID'),
      productionBranchName: requiredValue(values, 'CATALOG_PRODUCTION_NEON_BRANCH_NAME'),
      neonApiKey: requiredValue(values, 'NEON_API_KEY'),
    };
    if (!/^[a-z0-9-]+$/.test(remoteConfiguration.projectId) ||
      !/^br-[a-z0-9-]+$/.test(remoteConfiguration.testBranchId) ||
      !/^br-[a-z0-9-]+$/.test(remoteConfiguration.productionBranchId) ||
      remoteConfiguration.testBranchId === remoteConfiguration.productionBranchId) {
      throw new CatalogTestEnvironmentError('Neon project and distinct test/production branch identities are required.');
    }
    neonConfiguration = remoteConfiguration;
  }
  if (database.local !== direct.local) {
    throw new CatalogTestEnvironmentError('Test DATABASE_URL and DIRECT_URL must use the same verified database provider.');
  }
  if (!database.local && /-pooler(?:\.|$)/i.test(direct.url.hostname)) {
    throw new CatalogTestEnvironmentError('CATALOG_TEST_DIRECT_URL must use the direct, non-pooled Neon endpoint.');
  }

  const config: CatalogTestConfiguration = {
    databaseUrl,
    directUrl,
    databaseName: expectedDatabase,
    ...neonConfiguration,
    ...(values.CATALOG_WORKBOOK_FIXTURE ? { workbookFixture: values.CATALOG_WORKBOOK_FIXTURE } : {}),
  };
  assertNoConflictingDatabaseUrls(config, inherited);
  return config;
}

export function loadCatalogTestConfiguration(path: string, inherited: Environment) {
  let contents: string;
  try {
    contents = readFileSync(path, 'utf8');
  } catch {
    throw new CatalogTestEnvironmentError('Required local .env.test file is unavailable.');
  }
  return resolveCatalogTestConfiguration(contents, inherited);
}

export function createCatalogTestChildEnvironment(
  config: CatalogTestConfiguration,
  inherited: Environment,
): NodeJS.ProcessEnv {
  const isolated: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'CI'] as const) {
    const value = inherited[key];
    if (value) isolated[key] = value;
  }
  Object.assign(isolated, {
    DATABASE_URL: config.databaseUrl,
    DIRECT_URL: config.directUrl,
    CATALOG_TEST_DATABASE_URL: config.databaseUrl,
    CATALOG_TEST_DIRECT_URL: config.directUrl,
    CATALOG_TEST_NEON_DATABASE_NAME: config.databaseName,
  });
  if (config.projectId && config.testBranchId && config.testBranchName &&
    config.productionBranchId && config.productionBranchName && config.neonApiKey) {
    Object.assign(isolated, {
      CATALOG_TEST_NEON_PROJECT_ID: config.projectId,
      CATALOG_TEST_NEON_BRANCH_ID: config.testBranchId,
      CATALOG_TEST_NEON_BRANCH_NAME: config.testBranchName,
      CATALOG_PRODUCTION_NEON_BRANCH_ID: config.productionBranchId,
      CATALOG_PRODUCTION_NEON_BRANCH_NAME: config.productionBranchName,
      NEON_API_KEY: config.neonApiKey,
    });
  }
  if (config.workbookFixture) isolated.CATALOG_WORKBOOK_FIXTURE = config.workbookFixture;
  if (inherited.CATALOG_STRESS_ROLLBACK === '1') isolated.CATALOG_STRESS_ROLLBACK = '1';
  return isolated;
}

export async function executeCatalogTestCommand<T>(
  config: CatalogTestConfiguration,
  inherited: Environment,
  verify: (configuration: CatalogTestConfiguration) => Promise<void>,
  invoke: (configuration: CatalogTestConfiguration, isolatedEnvironment: NodeJS.ProcessEnv) => T,
) {
  assertNoConflictingDatabaseUrls(config, inherited);
  const isolatedEnvironment = createCatalogTestChildEnvironment(config, inherited);
  await verify(config);
  return invoke(config, isolatedEnvironment);
}
