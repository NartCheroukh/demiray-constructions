// Temporary read-only diagnostic against the disposable test DB only:
// list advisory locks and connections for the current database.
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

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
  const env = parseEnvFile('.env.test');
  const url = new URL(env.CATALOG_TEST_DIRECT_URL);
  if (!/_test$/.test(url.pathname)) throw new Error('Refusing: not a _test database.');
  const client = new PrismaClient({ datasources: { db: { url: env.CATALOG_TEST_DIRECT_URL } } });
  try {
    const db = await client.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    console.log('connected to:', db[0].db);
    const locks = await client.$queryRaw<unknown[]>`
      SELECT l.locktype, l.classid::text, l.objid::text, l.granted, a.pid, a.state, a.application_name,
             (now() - a.backend_start)::text AS backend_age
      FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory'`;
    console.log('advisory locks:', JSON.stringify(locks, null, 2));
    const sessions = await client.$queryRaw<unknown[]>`
      SELECT pid, state, application_name, (now() - backend_start)::text AS backend_age, (now() - state_change)::text AS state_age
      FROM pg_stat_activity WHERE datname = current_database()`;
    console.log('sessions on this database:', JSON.stringify(sessions, null, 2));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Diagnostic failed.');
  process.exitCode = 1;
});
