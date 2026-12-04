import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';

type Branch = { id: string; project_id: string; name: string; primary: boolean; default: boolean; protected: boolean };
type Endpoint = { project_id: string; branch_id: string; type: string; disabled: boolean; host: string; hosts?: { read_write_host?: string } };

class TestDatabaseVerificationError extends Error {}

function safeErrorKind(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error &&
    typeof error.code === 'string' && /^[A-Z][A-Z0-9_]{0,20}$/.test(error.code)) return error.code;
  if (error instanceof Error && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(error.name)) return error.name;
  return 'UnknownError';
}

function branch(value: unknown): Branch | null {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' ||
    !('project_id' in value) || typeof value.project_id !== 'string' || !('name' in value) || typeof value.name !== 'string' ||
    !('primary' in value) || typeof value.primary !== 'boolean' || !('default' in value) || typeof value.default !== 'boolean' ||
    !('protected' in value) || typeof value.protected !== 'boolean') return null;
  return { id: value.id, project_id: value.project_id, name: value.name, primary: value.primary, default: value.default, protected: value.protected };
}

function endpoint(value: unknown): Endpoint | null {
  if (!value || typeof value !== 'object' || !('project_id' in value) || typeof value.project_id !== 'string' ||
    !('branch_id' in value) || typeof value.branch_id !== 'string' || !('type' in value) || typeof value.type !== 'string' ||
    !('disabled' in value) || typeof value.disabled !== 'boolean' || !('host' in value) || typeof value.host !== 'string') return null;
  const hosts = 'hosts' in value && value.hosts && typeof value.hosts === 'object' &&
    'read_write_host' in value.hosts && typeof value.hosts.read_write_host === 'string'
    ? { read_write_host: value.hosts.read_write_host } : undefined;
  return { project_id: value.project_id, branch_id: value.branch_id, type: value.type, disabled: value.disabled, host: value.host, hosts };
}

export function validateTestDatabaseUrl(value: string) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !/^\/[a-zA-Z0-9_]+_test$/.test(url.pathname)) {
    throw new Error('Test bağlantısı adı _test ile biten özel bir PostgreSQL veritabanına işaret etmeli.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (local) return { url, local };
  if (!url.hostname.endsWith('.neon.tech') || (url.port && url.port !== '5432') ||
    url.searchParams.getAll('sslmode').length !== 1 || url.searchParams.get('sslmode') !== 'require' ||
    url.searchParams.getAll('sslaccept').length !== 1 || url.searchParams.get('sslaccept') !== 'strict' ||
    [...url.searchParams.keys()].some((key) => key !== 'sslmode' && key !== 'sslaccept' && key !== 'schema') ||
    url.searchParams.getAll('schema').length > 1 || (url.searchParams.has('schema') && url.searchParams.get('schema') !== 'public')) {
    throw new Error('Neon testi yalnızca doğrudan Neon endpointi, public şeması ve sslmode=require&sslaccept=strict ile kullanılabilir.');
  }
  return { url, local };
}

export function verifyNeonTestMetadata(project: string, testId: string, testName: string, productionId: string, productionName: string, host: string, test: Branch | null, production: Branch | null, endpoints: Endpoint[]) {
  if (!project || !/^br-[a-z0-9-]+$/.test(testId) || !/^br-[a-z0-9-]+$/.test(productionId) || testId === productionId ||
    !test || !production || !testName || !productionName || test.id !== testId || test.project_id !== project || test.name !== testName ||
    production.id !== productionId || production.project_id !== project || production.name !== productionName ||
    test.primary !== false || test.default !== false || test.protected !== false || /^(main|master|prod|production)$/i.test(test.name) ||
    !endpoints.some((endpoint) => endpoint.project_id === project && endpoint.branch_id === testId &&
      endpoint.type === 'read_write' && endpoint.disabled === false &&
      (endpoint.host === host || endpoint.hosts?.read_write_host === host))) {
    throw new TestDatabaseVerificationError('Neon test dalı, production dalı veya doğrudan endpoint kimliği doğrulanamadı.');
  }
}

export function canonicalNeonEndpointHost(host: string) {
  return host.replace(/-pooler(?=\.|$)/i, '');
}

async function readNeonApi(path: string, key: string): Promise<unknown> {
  const response = await fetch(`https://console.neon.tech/api/v2/${path}`, {
    headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new TestDatabaseVerificationError(`Neon kimlik doğrulaması başarısız (HTTP ${response.status}).`);
  return response.json();
}

type TestOptions = {
  emptySchema?: boolean;
  onQuery?: (event: Prisma.QueryEvent) => void;
  verificationEnvironment?: Record<string, string | undefined>;
};
type VerificationMode = 'standard' | 'empty-schema' | 'migration-fixture-seed' | 'migration-fixture-cleanup';
type MigrationRow = { migration_name: string; finished_at: Date | null; rolled_back_at: Date | null; started_at: Date };
type MigrationHistory = { present: boolean; rows: MigrationRow[] };

const safetyFixtureCategories = [
  { id: 'cmun872kv003h3pfro23prpuk', name: 'Hırdavat', slug: 'hirdavat', parentId: null },
  { id: 'cmun872lr00473pfrlxyfgkf7', name: 'İş Güvenliği Ekipmanları', slug: 'is-guvenligi-ekipmanlari', parentId: 'cmun872kv003h3pfro23prpuk' },
  { id: 'cmvi5m84v0001uffvasvtobk3', name: 'Çalışan güvenliği', slug: 'cal-san-guvenligi', parentId: 'cmun872lr00473pfrlxyfgkf7' },
  { id: 'cmvi5mmbc0005uffvc1pgaslj', name: 'Çevre Güvenliği', slug: 'cevre-guvenligi', parentId: 'cmun872lr00473pfrlxyfgkf7' },
] as const;

const migrationFixtureProducts = [
  { id: 'cmunoydeu004fp5jaficbuhy6', name: 'Çerçeveli Havalandırmalı Mühendis Bareti', slug: 'phase3-migration-fixture-hardhat', sku: 'PHASE3-MIGRATION-TEST-1' },
  { id: 'cmunoydew004hp5jasnffgatc', name: 'S3 SRC Kompozit Burunlu Su Geçirmez İş Ayakkabısı', slug: 'phase3-migration-fixture-shoes', sku: 'PHASE3-MIGRATION-TEST-2' },
  { id: 'phase3-migration-fixture-extra', name: 'Phase 3 temporary migration fixture', slug: 'phase3-migration-fixture-extra', sku: 'PHASE3-MIGRATION-TEST-3' },
] as const;

const projectFixtureCategories = [
  { id: 'project-management-category', name: 'Proje Yönetimi', slug: 'proje-yonetimi', parentId: null },
  { id: 'project-architecture-category', name: 'Mimari Tasarım', slug: 'mimari-tasarim', parentId: 'project-management-category' },
  { id: 'project-interior-category', name: 'İç Mimari Tasarım', slug: 'ic-mimari-tasarim', parentId: 'project-management-category' },
  { id: 'project-cost-management-category', name: 'Maliyet Yönetimi', slug: 'maliyet-yonetimi', parentId: 'project-management-category' },
] as const;

const migrationFixtureSettings = [
  ['project-page-architecture-title', 'project_page_mimari_tasarim_title', 'Mimari Tasarım'],
  ['project-page-architecture-content', 'project_page_mimari_tasarim_content', ''],
  ['project-page-architecture-image1', 'project_page_mimari_tasarim_image1', ''],
  ['project-page-architecture-image2', 'project_page_mimari_tasarim_image2', ''],
  ['project-page-interior-title', 'project_page_ic_mimari_tasarim_title', 'İç Mimari Tasarım'],
  ['project-page-interior-content', 'project_page_ic_mimari_tasarim_content', ''],
  ['project-page-interior-image1', 'project_page_ic_mimari_tasarim_image1', ''],
  ['project-page-interior-image2', 'project_page_ic_mimari_tasarim_image2', ''],
  ['project-page-cost-title', 'project_page_maliyet_yonetimi_title', 'Maliyet Yönetimi'],
  ['project-page-cost-intro', 'project_page_maliyet_yonetimi_intro', 'Proje maliyetlerini ve bütçe planlamasını birlikte yönetelim.'],
  ['project-page-cost-request-heading', 'project_page_maliyet_yonetimi_requestHeading', 'PROJE MALİYETİNİ\\nYÖNETELİM'],
  ['project-page-cost-request-gold', 'project_page_maliyet_yonetimi_requestHeadingGoldLine', '1'],
  ['project-page-cost-drawing-heading', 'project_page_maliyet_yonetimi_drawingHeading', 'Maliyet Planı Hazırlayalım'],
  ['project-page-cost-drawing-content', 'project_page_maliyet_yonetimi_drawingContent', ''],
  ['project-page-cost-additional1', 'project_page_maliyet_yonetimi_additionalContent1', ''],
  ['project-page-cost-additional2', 'project_page_maliyet_yonetimi_additionalContent2', ''],
  ['project-page-cost-image1', 'project_page_maliyet_yonetimi_image1', ''],
  ['project-page-cost-image2', 'project_page_maliyet_yonetimi_image2', ''],
  ['project-page-cost-image3', 'project_page_maliyet_yonetimi_image3', ''],
  ['project-page-cost-content', 'project_page_maliyet_yonetimi_content', ''],
] as const;

const migrationFixtureLocales = ['tr', 'en', 'ar', 'bs', 'hr', 'sr', 'ro', 'de', 'fr', 'it', 'es'] as const;

function localMigrationNames() {
  return readdirSync(join(process.cwd(), 'prisma', 'migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function readMigrationHistory(client: PrismaClient) {
  const [ledger] = await client.$queryRaw<Array<{ present: boolean }>>`
    SELECT to_regclass('"public"."_prisma_migrations"') IS NOT NULL AS present`;
  if (!ledger?.present) return { present: false, rows: [] } satisfies MigrationHistory;
  const rows = await client.$queryRaw<MigrationRow[]>`
    SELECT migration_name, finished_at, rolled_back_at, started_at
    FROM "_prisma_migrations"
    ORDER BY started_at, migration_name`;
  return { present: true, rows } satisfies MigrationHistory;
}

function migrationHistoryIssue(history: MigrationHistory, expected: string[]) {
  if (!history.present) return 'Prisma migration ledger is missing.';
  const completed = new Set(history.rows
    .filter((row) => row.finished_at !== null && row.rolled_back_at === null)
    .map((row) => row.migration_name));
  const completedInOrder = history.rows
    .filter((row) => row.finished_at !== null && row.rolled_back_at === null)
    .map((row) => row.migration_name);
  const expectedSet = new Set(expected);
  const missing = expected.filter((name) => !completed.has(name));
  const unexpected = [...completed].filter((name) => !expectedSet.has(name));
  const orderMismatch = completedInOrder.length !== expected.length ||
    completedInOrder.some((name, index) => name !== expected[index]);
  const incomplete = history.rows
    .filter((row) => row.finished_at === null && row.rolled_back_at === null)
    .map((row) => row.migration_name);
  if (!missing.length && !unexpected.length && !orderMismatch && !incomplete.length) return null;
  return [
    missing.length ? `missing=${missing.join(',')}` : '',
    unexpected.length ? `unexpected=${unexpected.join(',')}` : '',
    orderMismatch ? 'migration order differs from the local history' : '',
    incomplete.length ? `incomplete=${incomplete.join(',')}` : '',
  ].filter(Boolean).join('; ');
}

async function openVerifiedTestDatabase(databaseUrl: string, options: TestOptions = {}, mode: VerificationMode = options.emptySchema ? 'empty-schema' : 'standard') {
  const environment = options.verificationEnvironment ?? process.env;
  const { url, local } = validateTestDatabaseUrl(databaseUrl);
  if (!local) {
    const database = environment.CATALOG_TEST_NEON_DATABASE_NAME ?? '';
    const project = environment.CATALOG_TEST_NEON_PROJECT_ID ?? '';
    const testId = environment.CATALOG_TEST_NEON_BRANCH_ID ?? '';
    const productionId = environment.CATALOG_PRODUCTION_NEON_BRANCH_ID ?? '';
    const testName = environment.CATALOG_TEST_NEON_BRANCH_NAME ?? '';
    const productionName = environment.CATALOG_PRODUCTION_NEON_BRANCH_NAME ?? '';
    const key = environment.NEON_API_KEY ?? '';
    if (!/^[a-zA-Z0-9_]+_test$/.test(database) || url.pathname !== `/${database}` ||
      !/^[a-z0-9-]+$/.test(project) || !/^br-[a-z0-9-]+$/.test(testId) || !/^br-[a-z0-9-]+$/.test(productionId) || !key) {
      throw new Error('Onaylı test veritabanı adı, Neon test ve production dal kimlikleri, proje kimliği ve Neon API anahtarı gereklidir.');
    }
    const [testResponse, productionResponse, endpointResponse] = await Promise.all([
      readNeonApi(`projects/${project}/branches/${testId}`, key),
      readNeonApi(`projects/${project}/branches/${productionId}`, key),
      readNeonApi(`projects/${project}/endpoints`, key),
    ]);
    if (!testResponse || typeof testResponse !== 'object' || !('branch' in testResponse) ||
      !productionResponse || typeof productionResponse !== 'object' || !('branch' in productionResponse) ||
      !endpointResponse || typeof endpointResponse !== 'object' || !('endpoints' in endpointResponse) || !Array.isArray(endpointResponse.endpoints)) {
      throw new TestDatabaseVerificationError('Neon API yanıtı doğrulanamadı.');
    }
    const endpointHost = canonicalNeonEndpointHost(url.hostname);
    verifyNeonTestMetadata(project, testId, testName, productionId, productionName, endpointHost, branch(testResponse.branch), branch(productionResponse.branch),
      endpointResponse.endpoints.map(endpoint).filter((value): value is Endpoint => value !== null));
  }
  const client = new PrismaClient({ datasources: { db: { url: databaseUrl } }, log: [{ emit: 'event', level: 'query' }] });
  if (options.onQuery) client.$on('query', options.onQuery);
  try {
    if (local) {
      const identity = await client.$queryRaw<Array<{ project: string | null; branch: string | null; database: string }>>`
        SELECT current_setting('neon.project_id', true) AS project, current_setting('neon.branch_id', true) AS branch, current_database() AS database`;
      if (identity.length !== 1 || identity[0].project || identity[0].branch || identity[0].database !== url.pathname.slice(1)) {
        throw new TestDatabaseVerificationError('Loopback bağlantısı Neon veritabanına yönlendiriliyor; test durduruldu.');
      }
    } else {
      const identity = await client.$queryRaw<Array<{ project: string | null; branch: string | null; database: string }>>`
        SELECT current_setting('neon.project_id', true) AS project, current_setting('neon.branch_id', true) AS branch, current_database() AS database`;
      if (identity.length !== 1 || identity[0].project !== environment.CATALOG_TEST_NEON_PROJECT_ID ||
        identity[0].branch !== environment.CATALOG_TEST_NEON_BRANCH_ID ||
        identity[0].branch === environment.CATALOG_PRODUCTION_NEON_BRANCH_ID || identity[0].database !== url.pathname.slice(1)) {
        throw new TestDatabaseVerificationError('Bağlanılan veritabanının Neon kimliği doğrulanamadı.');
      }
    }

    if (mode === 'empty-schema') {
      const objects = await client.$queryRaw<Array<{ count: bigint }>>`
        SELECT
          (SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND nspname NOT LIKE 'pg_%') +
          (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public') +
          (SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd', 'c')) +
          (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS count`;
      if (objects[0]?.count !== 0n) throw new TestDatabaseVerificationError('Test veritabanı boş değil; mevcut verilere dokunulmayacak.');
    } else {
      const tables = await client.$queryRaw<Array<{ schema: string; name: string }>>`
        SELECT n.nspname AS schema, c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_%'`;
      const requiredTables = mode === 'migration-fixture-seed'
        ? ['Product', 'Category']
        : ['User', 'Product', 'Category', 'CatalogImport', 'CatalogImportRow', 'PriceHistory', 'PriceUpdateBatch', 'AuditLog'];
      if (tables.some((table) => table.schema !== 'public') ||
        !requiredTables.every((name) => tables.some((table) => table.name === name))) {
        throw new TestDatabaseVerificationError('Test veritabanı şeması doğrulanamadı.');
      }

      const migrationHistoryTable = '_prisma_migrations';
      const migrationFixtureTables = new Set([migrationHistoryTable]);
      if (mode === 'migration-fixture-cleanup') {
        for (const name of ['Product', 'Category', 'SiteSetting', 'SiteLocale']) migrationFixtureTables.add(name);
      }
      const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
      const checks = tables
        .filter((table) => !migrationFixtureTables.has(table.name))
        .map((table) => Prisma.sql`EXISTS(SELECT 1 FROM ${Prisma.raw(quote(table.schema))}.${Prisma.raw(quote(table.name))} LIMIT 1)`);
      const result = checks.length
        ? await client.$queryRaw<Array<{ has_data: boolean }>>(Prisma.sql`SELECT ${Prisma.join(checks, ' OR ')} AS has_data`)
        : [];
      if (checks.length && (result.length !== 1 || result[0].has_data !== false)) {
        throw new TestDatabaseVerificationError('Test veritabanı boş değil; mevcut verilere dokunulmayacak.');
      }

      const migrationHistory = await readMigrationHistory(client);
      const expectedMigrations = mode === 'migration-fixture-seed'
        ? ['0_init', '1_product_sort_order']
        : localMigrationNames();
      const historyIssue = migrationHistoryIssue(migrationHistory, expectedMigrations);
      if (historyIssue) {
        throw new TestDatabaseVerificationError(`Prisma migration history doğrulanamadı (${historyIssue}).`);
      }

      if (mode !== 'migration-fixture-seed') {
        const columns = await client.$queryRaw<Array<{ table_name: string; column_name: string }>>`
          SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = 'public'
            AND (
              (table_name = 'Product' AND column_name IN ('eurPriceEstimate', 'eurPriceEstimateMetadata')) OR
              (table_name = 'ProductVariant' AND column_name IN ('eurPriceEstimate', 'eurPriceEstimateMetadata'))
            )`;
        const requiredColumns = [
          ['Product', 'eurPriceEstimate'],
          ['Product', 'eurPriceEstimateMetadata'],
          ['ProductVariant', 'eurPriceEstimate'],
          ['ProductVariant', 'eurPriceEstimateMetadata'],
        ] as const;
        const missingColumns = requiredColumns.filter(([table, column]) =>
          !columns.some((found) => found.table_name === table && found.column_name === column));
        if (missingColumns.length) {
          throw new TestDatabaseVerificationError(
            `Test veritabanı şeması güncel değil; eksik sütunlar: ${missingColumns.map(([table, column]) => `${table}.${column}`).join(', ')}.`,
          );
        }
      }
    }
  } catch (error) {
    await client.$disconnect();
    if (error instanceof TestDatabaseVerificationError) throw error;
    throw new Error(`Test veritabanı bağlantısı, şeması veya boşluk kontrolü doğrulanamadı (${safeErrorKind(error)}).`, { cause: error });
  }
  return client;
}

export async function connectCatalogTestDatabase(databaseUrl: string, options: TestOptions = {}) {
  const directUrl = process.env.CATALOG_TEST_DIRECT_URL;
  if (!directUrl) throw new TestDatabaseVerificationError('A verified test DIRECT_URL is required before database access.');
  await verifyCatalogTestDatabasePair(databaseUrl, directUrl, options);
  return openVerifiedTestDatabase(databaseUrl, options);
}

export async function verifyCatalogTestDatabasePair(
  databaseUrl: string,
  directUrl: string,
  options: TestOptions = {},
  mode: VerificationMode = options.emptySchema ? 'empty-schema' : 'standard',
) {
  const database = validateTestDatabaseUrl(databaseUrl);
  const direct = validateTestDatabaseUrl(directUrl);
  const environment = options.verificationEnvironment ?? process.env;
  if (environment.CATALOG_TEST_DATABASE_URL !== databaseUrl ||
    environment.CATALOG_TEST_DIRECT_URL !== directUrl ||
    environment.CATALOG_TEST_NEON_DATABASE_NAME !== database.url.pathname.slice(1)) {
    throw new TestDatabaseVerificationError('Test URLs do not match the explicitly loaded test configuration.');
  }
  if (database.url.pathname !== direct.url.pathname || database.local !== direct.local) {
    throw new TestDatabaseVerificationError('Test DATABASE_URL ve DIRECT_URL aynı test veritabanını göstermelidir.');
  }
  const pooledClient = await openVerifiedTestDatabase(databaseUrl, options, mode);
  try {
    const directClient = await openVerifiedTestDatabase(directUrl, options, mode);
    await directClient.$disconnect();
  } finally {
    await pooledClient.$disconnect();
  }
}

export async function seedCatalogTestMigrationFixture(databaseUrl: string) {
  const directUrl = process.env.CATALOG_TEST_DIRECT_URL;
  if (!directUrl) throw new TestDatabaseVerificationError('A verified test DIRECT_URL is required before fixture writes.');
  await verifyCatalogTestDatabasePair(databaseUrl, directUrl, {}, 'migration-fixture-seed');
  const client = await openVerifiedTestDatabase(databaseUrl, {}, 'migration-fixture-seed');
  try {
    await client.$transaction(async (tx) => {
      for (const category of safetyFixtureCategories) {
        await tx.$executeRaw`
          INSERT INTO "Category" ("id", "name", "slug", "parentId", "createdAt", "updatedAt")
          VALUES (${category.id}, ${category.name}, ${category.slug}, ${category.parentId}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`;
      }
      for (const product of migrationFixtureProducts) {
        await tx.$executeRaw`
          INSERT INTO "Product" ("id", "name", "slug", "sku", "regularPrice", "categoryId", "createdAt", "updatedAt")
          VALUES (${product.id}, ${product.name}, ${product.slug}, ${product.sku}, 0, 'cmun872lr00473pfrlxyfgkf7', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`;
      }
    });
  } finally {
    await client.$disconnect();
  }
}

export async function cleanupCatalogTestMigrationFixture(databaseUrl: string) {
  const directUrl = process.env.CATALOG_TEST_DIRECT_URL;
  if (!directUrl) throw new TestDatabaseVerificationError('A verified test DIRECT_URL is required before fixture cleanup.');
  await verifyCatalogTestDatabasePair(databaseUrl, directUrl, {}, 'migration-fixture-cleanup');
  const client = await openVerifiedTestDatabase(databaseUrl, {}, 'migration-fixture-cleanup');
  try {
    const finalSafetyCategories = safetyFixtureCategories.map((category) =>
      category.id === 'cmun872lr00473pfrlxyfgkf7' ? { ...category, parentId: null } : category);
    const expectedCategories = [...finalSafetyCategories, ...projectFixtureCategories];
    const categories = await client.$queryRaw<Array<{ id: string; name: string; slug: string; parentId: string | null }>>`
      SELECT id, name, slug, "parentId" FROM "Category"`;
    const categoryFixtureMatches = categories.length === expectedCategories.length && expectedCategories.every((expected) =>
      categories.some((actual) => actual.id === expected.id && actual.name === expected.name &&
        actual.slug === expected.slug && actual.parentId === expected.parentId));

    const products = await client.$queryRaw<Array<{ id: string; name: string; slug: string; sku: string; categoryId: string | null }>>`
      SELECT id, name, slug, sku, "categoryId" FROM "Product"`;
    const productFixtureMatches = products.length === migrationFixtureProducts.length && migrationFixtureProducts.every((expected) =>
      products.some((actual) => actual.id === expected.id && actual.name === expected.name &&
        actual.slug === expected.slug && actual.sku === expected.sku && actual.categoryId === 'cmun872lr00473pfrlxyfgkf7'));

    const settings = await client.$queryRaw<Array<{ id: string; key: string; value: string }>>`
      SELECT id, key, value FROM "SiteSetting"`;
    const settingsFixtureMatches = settings.length === migrationFixtureSettings.length && migrationFixtureSettings.every(([id, key, value]) =>
      settings.some((actual) => actual.id === id && actual.key === key && actual.value === value));

    const locales = await client.$queryRaw<Array<{ code: string; isActive: boolean }>>`
      SELECT code, "isActive" FROM "SiteLocale"`;
    const localeFixtureMatches = locales.length === migrationFixtureLocales.length && migrationFixtureLocales.every((code) =>
      locales.some((actual) => actual.code === code && actual.isActive === (code !== 'it' && code !== 'es')));
    if (!categoryFixtureMatches || !productFixtureMatches || !settingsFixtureMatches || !localeFixtureMatches) {
      throw new TestDatabaseVerificationError(
        `Migration fixture check failed; cleanup refused (categories ${categories.length}/${expectedCategories.length}:${categoryFixtureMatches}, ` +
        `products ${products.length}/${migrationFixtureProducts.length}:${productFixtureMatches}, ` +
        `settings ${settings.length}/${migrationFixtureSettings.length}:${settingsFixtureMatches}, ` +
        `locales ${locales.length}/${migrationFixtureLocales.length}:${localeFixtureMatches}).`,
      );
    }

    await client.$transaction(async (tx) => {
      const productCount = await tx.$executeRaw`
        DELETE FROM "Product" WHERE id IN (${Prisma.join(migrationFixtureProducts.map((product) => product.id))})`;
      const leafCategoryIds = [
        'cmvi5m84v0001uffvasvtobk3', 'cmvi5mmbc0005uffvc1pgaslj',
        'project-architecture-category', 'project-interior-category', 'project-cost-management-category',
      ];
      const leafCategoryCount = await tx.$executeRaw`
        DELETE FROM "Category" WHERE id IN (${Prisma.join(leafCategoryIds)})`;
      const rootCategoryIds = [
        'cmun872lr00473pfrlxyfgkf7', 'cmun872kv003h3pfro23prpuk', 'project-management-category',
      ];
      const rootCategoryCount = await tx.$executeRaw`
        DELETE FROM "Category" WHERE id IN (${Prisma.join(rootCategoryIds)})`;
      const settingCount = await tx.$executeRaw`
        DELETE FROM "SiteSetting" WHERE id IN (${Prisma.join(migrationFixtureSettings.map(([id]) => id))})`;
      const localeCount = await tx.$executeRaw`
        DELETE FROM "SiteLocale" WHERE code IN (${Prisma.join(migrationFixtureLocales)})`;
      if (productCount !== migrationFixtureProducts.length || leafCategoryCount !== leafCategoryIds.length ||
        rootCategoryCount !== rootCategoryIds.length || settingCount !== migrationFixtureSettings.length ||
        localeCount !== migrationFixtureLocales.length) {
        throw new TestDatabaseVerificationError('Not all migration test fixtures were removed; cleanup transaction rolled back.');
      }
    });
  } finally {
    await client.$disconnect();
  }
}
