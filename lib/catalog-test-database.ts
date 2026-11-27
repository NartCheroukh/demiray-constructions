import { Prisma, PrismaClient } from '@prisma/client';

type Branch = { id: string; project_id: string; name: string; primary: boolean; default: boolean; protected: boolean };
type Endpoint = { project_id: string; branch_id: string; type: string; disabled: boolean; host: string; hosts?: { read_write_host?: string } };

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
    throw new Error('Neon test dalı, production dalı veya doğrudan endpoint kimliği doğrulanamadı.');
  }
}

async function readNeonApi(path: string, key: string): Promise<unknown> {
  const response = await fetch(`https://console.neon.tech/api/v2/${path}`, {
    headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Neon kimlik doğrulaması başarısız (HTTP ${response.status}).`);
  return response.json();
}

type TestOptions = { emptySchema?: boolean; onQuery?: (event: Prisma.QueryEvent) => void };

async function openVerifiedTestDatabase(databaseUrl: string, options: TestOptions = {}) {
  const { url, local } = validateTestDatabaseUrl(databaseUrl);
  if (!local) {
    const database = process.env.CATALOG_TEST_NEON_DATABASE_NAME ?? '';
    const project = process.env.CATALOG_TEST_NEON_PROJECT_ID ?? '';
    const testId = process.env.CATALOG_TEST_NEON_BRANCH_ID ?? '';
    const productionId = process.env.CATALOG_PRODUCTION_NEON_BRANCH_ID ?? '';
    const testName = process.env.CATALOG_TEST_NEON_BRANCH_NAME ?? '';
    const productionName = process.env.CATALOG_PRODUCTION_NEON_BRANCH_NAME ?? '';
    const key = process.env.NEON_API_KEY ?? '';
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
      throw new Error('Neon API yanıtı doğrulanamadı.');
    }
    verifyNeonTestMetadata(project, testId, testName, productionId, productionName, url.hostname, branch(testResponse.branch), branch(productionResponse.branch),
      endpointResponse.endpoints.map(endpoint).filter((value): value is Endpoint => value !== null));
  }
  const client = new PrismaClient({ datasources: { db: { url: databaseUrl } }, log: [{ emit: 'event', level: 'query' }] });
  if (options.onQuery) client.$on('query', options.onQuery);
  try {
    if (local) {
      const identity = await client.$queryRaw<Array<{ project: string | null; branch: string | null }>>`
        SELECT current_setting('neon.project_id', true) AS project, current_setting('neon.branch_id', true) AS branch`;
      if (identity.length !== 1 || identity[0].project || identity[0].branch) {
        throw new Error('Loopback bağlantısı Neon veritabanına yönlendiriliyor; test durduruldu.');
      }
    } else {
      const identity = await client.$queryRaw<Array<{ project: string | null; branch: string | null; database: string }>>`
        SELECT current_setting('neon.project_id', true) AS project, current_setting('neon.branch_id', true) AS branch, current_database() AS database`;
      if (identity.length !== 1 || identity[0].project !== process.env.CATALOG_TEST_NEON_PROJECT_ID ||
        identity[0].branch !== process.env.CATALOG_TEST_NEON_BRANCH_ID ||
        identity[0].branch === process.env.CATALOG_PRODUCTION_NEON_BRANCH_ID || identity[0].database !== url.pathname.slice(1)) {
        throw new Error('Bağlanılan veritabanının Neon kimliği doğrulanamadı.');
      }
      if (options.emptySchema) {
        const objects = await client.$queryRaw<Array<{ count: bigint }>>`
          SELECT
            (SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND nspname NOT LIKE 'pg_%') +
            (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public') +
            (SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd', 'c')) +
            (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS count`;
        if (objects[0]?.count !== 0n) throw new Error('Test veritabanı boş değil; mevcut verilere dokunulmayacak.');
      } else {
        const tables = await client.$queryRaw<Array<{ schema: string; name: string }>>`
          SELECT n.nspname AS schema, c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_%'`;
        if (tables.some((table) => table.schema !== 'public') ||
          !['User', 'Product', 'Category', 'CatalogImport', 'CatalogImportRow', 'PriceHistory', 'PriceUpdateBatch', 'AuditLog']
            .every((name) => tables.some((table) => table.name === name))) {
          throw new Error('Test veritabanı şeması doğrulanamadı.');
        }
        const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
        const checks = tables.map((table) => Prisma.sql`EXISTS(SELECT 1 FROM ${Prisma.raw(quote(table.schema))}.${Prisma.raw(quote(table.name))} LIMIT 1)`);
        const result = await client.$queryRaw<Array<{ has_data: boolean }>>(Prisma.sql`SELECT ${Prisma.join(checks, ' OR ')} AS has_data`);
        if (result.length !== 1 || result[0].has_data !== false) throw new Error('Test veritabanı boş değil; mevcut verilere dokunulmayacak.');
      }
    }
  } catch (error) {
    await client.$disconnect();
    if (error instanceof Error && (error.message.startsWith('Bağlanılan') || error.message.startsWith('Test veritabanı') || error.message.startsWith('Loopback'))) throw error;
    throw new Error('Test veritabanı bağlantısı, şeması veya boşluk kontrolü doğrulanamadı.');
  }
  return client;
}

export async function connectCatalogTestDatabase(databaseUrl: string, options: TestOptions = {}) {
  return openVerifiedTestDatabase(databaseUrl, options);
}
