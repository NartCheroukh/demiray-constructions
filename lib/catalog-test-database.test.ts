import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalNeonEndpointHost, validateTestDatabaseUrl, verifyNeonTestMetadata } from './catalog-test-database';

test('requires a dedicated test database and a verified direct Neon connection', () => {
  assert.equal(validateTestDatabaseUrl('postgresql://test@127.0.0.1/catalog_test').local, true);
  assert.throws(() => validateTestDatabaseUrl('postgresql://test@127.0.0.1/neondb'));
  assert.throws(() => validateTestDatabaseUrl('postgresql://test@host.neon.tech/catalog_test?sslmode=require'));
  assert.throws(() => validateTestDatabaseUrl('postgresql://test@host.neon.tech/catalog_test?sslmode=verify-full'));
  assert.throws(() => validateTestDatabaseUrl('postgresql://test@host.neon.tech/catalog_test?sslmode=require&sslaccept=strict&options=x'));
  assert.equal(validateTestDatabaseUrl('postgresql://test@host.neon.tech/catalog_test?sslmode=require&sslaccept=strict').local, false);
  assert.equal(canonicalNeonEndpointHost('ep-example-pooler.us-east-2.aws.neon.tech'), 'ep-example.us-east-2.aws.neon.tech');
});

test('rejects production, protected, misidentified and mismatched Neon branches', () => {
  const project = 'project-example';
  const testBranch = { id: 'br-test', project_id: project, name: 'catalog-check', primary: false, default: false, protected: false };
  const production = { id: 'br-prod', project_id: project, name: 'production', primary: true, default: true, protected: true };
  const endpoints = [{ project_id: project, branch_id: 'br-test', type: 'read_write', disabled: false, host: 'test.neon.tech' }];
  const verify = (branch = testBranch, host = 'test.neon.tech', prod = production) =>
    verifyNeonTestMetadata(project, 'br-test', 'catalog-check', 'br-prod', 'production', host, branch, prod, endpoints);
  assert.doesNotThrow(() => verify());
  assert.throws(() => verify({ ...testBranch, default: true }));
  assert.throws(() => verify({ ...testBranch, protected: true }));
  assert.throws(() => verify({ ...testBranch, name: 'production' }));
  assert.throws(() => verify(testBranch, 'production.neon.tech'));
  assert.throws(() => verify(testBranch, 'test.neon.tech', { ...production, id: 'br-other' }), /Neon test dalı, production dalı veya doğrudan endpoint kimliği doğrulanamadı/);
  assert.throws(() => verifyNeonTestMetadata(project, 'br-test', 'catalog-check', 'br-test', 'production', 'test.neon.tech', testBranch, production, endpoints));
});
