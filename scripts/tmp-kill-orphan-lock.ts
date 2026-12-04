// Temporary: terminate orphaned idle backends holding the Prisma migrate
// advisory lock on the disposable *_test database only.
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
    const terminated = await client.$queryRaw<Array<{ pid: number; ok: boolean }>>`
      SELECT a.pid, pg_terminate_backend(a.pid) AS ok
      FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.objid = 72707369 AND l.granted
        AND a.state = 'idle' AND a.pid <> pg_backend_pid()
        AND a.datname = current_database()`;
    console.log('terminated orphaned lock holders:', JSON.stringify(terminated));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Terminate failed.');
  process.exitCode = 1;
});
