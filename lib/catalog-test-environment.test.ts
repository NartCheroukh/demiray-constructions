import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCatalogTestChildEnvironment,
  executeCatalogTestCommand,
  resolveCatalogTestConfiguration,
} from './catalog-test-environment';
import { canonicalNeonEndpointHost, verifyNeonTestMetadata } from './catalog-test-database';

const configText = [
  'CATALOG_TEST_DATABASE_URL=postgresql://test:test@ep-isolated-pooler.neon.tech/demiray_isolated_test?sslmode=require&sslaccept=strict',
  'CATALOG_TEST_DIRECT_URL=postgresql://test:test@ep-isolated.neon.tech/demiray_isolated_test?sslmode=require&sslaccept=strict',
  'CATALOG_TEST_NEON_DATABASE_NAME=demiray_isolated_test',
  'CATALOG_TEST_NEON_PROJECT_ID=synthetic-project',
  'CATALOG_TEST_NEON_BRANCH_ID=br-synthetic-test',
  'CATALOG_TEST_NEON_BRANCH_NAME=synthetic-test',
  'CATALOG_PRODUCTION_NEON_BRANCH_ID=br-synthetic-production',
  'CATALOG_PRODUCTION_NEON_BRANCH_NAME=synthetic-production',
  'NEON_API_KEY=synthetic-test-key',
  'CATALOG_WORKBOOK_FIXTURE=C:\\fixtures\\catalog.xlsx',
].join('\n');

test('missing test environment fails before verification or subprocess execution', async () => {
  let verificationCalls = 0;
  let subprocessCalls = 0;
  assert.throws(() => resolveCatalogTestConfiguration('', {}), /Missing required .env\.test key/);
  await assert.rejects(async () => {
    const config = resolveCatalogTestConfiguration('', {});
    await executeCatalogTestCommand(config, {}, async () => { verificationCalls += 1; }, () => { subprocessCalls += 1; });
  });
  assert.equal(verificationCalls, 0);
  assert.equal(subprocessCalls, 0);
});

test('malformed test URL fails before verification or subprocess execution', async () => {
  const malformed = configText.replace(
    'CATALOG_TEST_DATABASE_URL=postgresql://test:test@ep-isolated-pooler.neon.tech/demiray_isolated_test?sslmode=require&sslaccept=strict',
    'CATALOG_TEST_DATABASE_URL=not-a-database-url',
  );
  let subprocessCalls = 0;
  assert.throws(() => resolveCatalogTestConfiguration(malformed, {}), /valid dedicated local or verified Neon/);
  await assert.rejects(async () => {
    const config = resolveCatalogTestConfiguration(malformed, {});
    await executeCatalogTestCommand(config, {}, async () => {}, () => { subprocessCalls += 1; });
  });
  assert.equal(subprocessCalls, 0);
});

test('stale test schema is rejected before the migration or test subprocess', async () => {
  let subprocessCalls = 0;
  await assert.rejects(
    executeCatalogTestCommand(
      resolveCatalogTestConfiguration(configText, {}),
      {},
      async () => { throw new Error('stale schema'); },
      () => { subprocessCalls += 1; },
    ),
    /stale schema/,
  );
  assert.equal(subprocessCalls, 0);
});

test('workspace production credentials inherited before test configuration are rejected', async () => {
  const inherited = {
    DATABASE_URL: 'postgresql://workspace@ep-prod.neon.tech/neondb?sslmode=require&sslaccept=strict',
    DIRECT_URL: 'postgresql://workspace@ep-prod-direct.neon.tech/neondb?sslmode=require&sslaccept=strict',
  };
  let verificationCalls = 0;
  let subprocessCalls = 0;
  assert.throws(() => resolveCatalogTestConfiguration(configText, inherited), /Conflicting inherited DATABASE_URL/);
  await assert.rejects(async () => {
    const config = resolveCatalogTestConfiguration(configText, inherited);
    await executeCatalogTestCommand(config, inherited, async () => { verificationCalls += 1; }, () => { subprocessCalls += 1; });
  });
  assert.equal(verificationCalls, 0);
  assert.equal(subprocessCalls, 0);
});

test('production direct endpoint paired with isolated database URL fails identity verification', async () => {
  const productionDirect = configText.replace(
    'CATALOG_TEST_DIRECT_URL=postgresql://test:test@ep-isolated.neon.tech',
    'CATALOG_TEST_DIRECT_URL=postgresql://test:test@ep-production-direct.neon.tech',
  );
  const config = resolveCatalogTestConfiguration(productionDirect, {});
  let subprocessCalls = 0;
  await assert.rejects(
    executeCatalogTestCommand(config, {}, async (verified) => {
      const testBranch = {
        id: verified.testBranchId ?? '',
        project_id: verified.projectId ?? '',
        name: verified.testBranchName ?? '',
        primary: false,
        default: false,
        protected: false,
      };
      const productionBranch = {
        id: verified.productionBranchId ?? '',
        project_id: verified.projectId ?? '',
        name: verified.productionBranchName ?? '',
        primary: true,
        default: true,
        protected: true,
      };
      verifyNeonTestMetadata(
        verified.projectId ?? '',
        verified.testBranchId ?? '',
        verified.testBranchName ?? '',
        verified.productionBranchId ?? '',
        verified.productionBranchName ?? '',
        new URL(verified.directUrl).hostname,
        testBranch,
        productionBranch,
        [{ project_id: verified.projectId ?? '', branch_id: verified.productionBranchId ?? '', type: 'read_write', disabled: false, host: 'ep-production-direct.neon.tech' }],
      );
    }, () => { subprocessCalls += 1; }),
    /Neon test dalı, production dalı veya doğrudan endpoint kimliği doğrulanamadı/,
  );
  assert.equal(subprocessCalls, 0);
});

test('mismatched database names in the pooled and direct URLs are rejected', () => {
  const mismatched = configText.replace('/demiray_isolated_test?sslmode=require&sslaccept=strict', '/other_test?sslmode=require&sslaccept=strict');
  assert.throws(() => resolveCatalogTestConfiguration(mismatched, {}), /configured dedicated _test database/);
});

test('unverified endpoint host fails before subprocess execution', async () => {
  const unknownHost = configText.replace(
    'CATALOG_TEST_DIRECT_URL=postgresql://test:test@ep-isolated.neon.tech',
    'CATALOG_TEST_DIRECT_URL=postgresql://test:test@unlisted.neon.tech',
  );
  const config = resolveCatalogTestConfiguration(unknownHost, {});
  let subprocessCalls = 0;
  await assert.rejects(
    executeCatalogTestCommand(config, {}, async () => { throw new Error('endpoint is not listed by Neon metadata'); },
      () => { subprocessCalls += 1; }),
    /endpoint is not listed by Neon metadata/,
  );
  assert.equal(subprocessCalls, 0);
});

test('test file cannot load workspace database keys in an unsafe order', () => {
  const unsafeFile = `${configText}\nDIRECT_URL=postgresql://workspace@ep-prod.neon.tech/neondb`;
  assert.throws(() => resolveCatalogTestConfiguration(unsafeFile, {}), /must use CATALOG_TEST_DATABASE_URL/);
  assert.throws(() => resolveCatalogTestConfiguration(configText, {
    DIRECT_URL: 'postgresql://workspace@ep-prod.neon.tech/neondb?sslmode=require&sslaccept=strict',
  }), /Conflicting inherited DIRECT_URL/);
});

test('valid isolated config verifies both identities and passes a minimal explicit child environment', async () => {
  const inherited = {
    PATH: 'C:\\node',
    SystemRoot: 'C:\\Windows',
    AWS_SECRET_ACCESS_KEY: 'must-not-be-forwarded',
    DATABASE_URL: 'postgresql://test:test@ep-isolated-pooler.neon.tech/demiray_isolated_test?sslmode=require&sslaccept=strict',
    DIRECT_URL: 'postgresql://test:test@ep-isolated.neon.tech/demiray_isolated_test?sslmode=require&sslaccept=strict',
    CATALOG_STRESS_ROLLBACK: '1',
  };
  const config = resolveCatalogTestConfiguration(configText, inherited);
  let verifiedDatabase = false;
  let verifiedDirect = false;
  const calls = await executeCatalogTestCommand(config, inherited, async (verified) => {
    const testBranch = {
      id: verified.testBranchId ?? '',
      project_id: verified.projectId ?? '',
      name: verified.testBranchName ?? '',
      primary: false,
      default: false,
      protected: false,
    };
    const productionBranch = {
      id: verified.productionBranchId ?? '',
      project_id: verified.projectId ?? '',
      name: verified.productionBranchName ?? '',
      primary: true,
      default: true,
      protected: true,
    };
    const endpoint = {
      project_id: verified.projectId ?? '',
      branch_id: verified.testBranchId ?? '',
      type: 'read_write',
      disabled: false,
      host: 'ep-isolated.neon.tech',
    };
    for (const url of [verified.databaseUrl, verified.directUrl]) {
      verifyNeonTestMetadata(
        verified.projectId ?? '',
        verified.testBranchId ?? '',
        verified.testBranchName ?? '',
        verified.productionBranchId ?? '',
        verified.productionBranchName ?? '',
        canonicalNeonEndpointHost(new URL(url).hostname),
        testBranch,
        productionBranch,
        [endpoint],
      );
    }
    verifiedDatabase = verified.databaseUrl === config.databaseUrl;
    verifiedDirect = verified.directUrl === config.directUrl;
  }, (_verified, childEnvironment) => {
    assert.equal(childEnvironment.DATABASE_URL, config.databaseUrl);
    assert.equal(childEnvironment.DIRECT_URL, config.directUrl);
    assert.equal(childEnvironment.CATALOG_TEST_DATABASE_URL, config.databaseUrl);
    assert.equal(childEnvironment.CATALOG_TEST_DIRECT_URL, config.directUrl);
    assert.equal(childEnvironment.AWS_SECRET_ACCESS_KEY, undefined);
    assert.equal(childEnvironment.NODE_OPTIONS, undefined);
    assert.equal(childEnvironment.CATALOG_WORKBOOK_FIXTURE, config.workbookFixture);
    assert.equal(childEnvironment.CATALOG_STRESS_ROLLBACK, '1');
    return 1;
  });
  assert.equal(verifiedDatabase, true);
  assert.equal(verifiedDirect, true);
  assert.equal(calls, 1);
  assert.equal(
    createCatalogTestChildEnvironment(config, { CATALOG_STRESS_ROLLBACK: 'true' }).CATALOG_STRESS_ROLLBACK,
    undefined,
  );
});
