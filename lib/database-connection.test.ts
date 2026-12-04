import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import { getRuntimeDatabaseUrl, getTemporaryDatabaseErrorKind, retryDatabaseRead } from './database-connection';

test('allows Neon startup time without changing database identity, SSL, or explicit timeouts', () => {
  const original = new URL('postgresql://user:password@ep-example-pooler.region.neon.tech/app?sslmode=require&sslaccept=strict');
  const configured = new URL(getRuntimeDatabaseUrl(original.toString()) ?? '');
  assert.equal(configured.searchParams.get('connect_timeout'), '15');
  configured.searchParams.delete('connect_timeout');
  assert.equal(configured.toString(), original.toString());

  for (const value of [
    `${original}&connect_timeout=8`,
    `${original}&connect_timeout=0`,
    'postgresql://user:password@localhost:5432/app_test?sslmode=require',
    'postgresql://user:password@example.com/app',
  ]) {
    assert.equal(getRuntimeDatabaseUrl(value), value);
  }
  assert.equal(getRuntimeDatabaseUrl(undefined), undefined);
  assert.throws(() => getRuntimeDatabaseUrl('secret-invalid-url'), {
    message: 'DATABASE_URL must be a valid PostgreSQL connection URL.',
  });
});

test('recognizes Prisma connection failures, including initialization errors without codes', () => {
  for (const code of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037']) {
    assert.equal(getTemporaryDatabaseErrorKind(new Prisma.PrismaClientKnownRequestError('private details', {
      code, clientVersion: '5.22.0',
    })), code);
  }
  assert.equal(getTemporaryDatabaseErrorKind(new Prisma.PrismaClientInitializationError('private details', '5.22.0', 'P1001')), 'P1001');
  assert.equal(getTemporaryDatabaseErrorKind(new Prisma.PrismaClientInitializationError(
    "Can't reach database server at `private-host:5432`", '5.22.0',
  )), 'UNREACHABLE');
  for (const error of [
    new Error('application bug'),
    { code: 'P1001', message: 'not a Prisma error' },
    new Prisma.PrismaClientKnownRequestError('missing table', { code: 'P2021', clientVersion: '5.22.0' }),
    new Prisma.PrismaClientInitializationError('invalid credentials', '5.22.0', 'P1000'),
    new Prisma.PrismaClientInitializationError('invalid TLS certificate', '5.22.0', 'P1011'),
    new Prisma.PrismaClientInitializationError('engine configuration failure', '5.22.0'),
  ]) {
    assert.equal(getTemporaryDatabaseErrorKind(error), null);
  }
});

test('retries a transient read once, returns recovery, and logs only an allowlisted error kind', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const failure = new Prisma.PrismaClientInitializationError('private-connection-string', '5.22.0', 'P1001');
  const locales = ['tr', 'en', 'ar'];
  let calls = 0;
  const result = await retryDatabaseRead(async () => {
    if (++calls === 1) throw failure;
    return locales;
  });
  assert.equal(result, locales);
  assert.equal(calls, 2);
  assert.deepEqual(warn.mock.calls[0]?.arguments, [
    '[root-layout] Temporary database connection failure; retrying locale read once.', { kind: 'P1001' },
  ]);
});

test('propagates persistent connection failures and never retries application or authorization failures', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const [error, expectedCalls] of [
    [new Prisma.PrismaClientInitializationError('unreachable', '5.22.0', 'P1001'), 2],
    [new Prisma.PrismaClientInitializationError('invalid credentials', '5.22.0', 'P1000'), 1],
    [new Error('authorization failed'), 1],
  ] as const) {
    let calls = 0;
    await assert.rejects(retryDatabaseRead(async () => { calls++; throw error; }), (cause: unknown) => cause === error);
    assert.equal(calls, expectedCalls);
  }
});
