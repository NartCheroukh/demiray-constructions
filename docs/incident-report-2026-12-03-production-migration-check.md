# Production database migration-check incident

**Status:** owner review required; no release approval until the migration-ledger uncertainty is resolved.

## Chronology (UTC)

- **10:07:12** — `npm run test:catalog:prepare` used the then-current ignored `.env.test`. It stopped at the empty-schema guard because the configured test database already contained schema objects. It did not start a migration subprocess.
- **10:08:48** — An ad-hoc Node repair command was run from the repository root. It imported the test fixture helpers and spawned Prisma:

  ```text
  node --env-file=.env.test --import tsx --input-type=module
  ```

  The inline script called `spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { env: process.env, ... })`. Its working directory was the repository root. The script had set the test fixture helper's explicit URL to the isolated test database, but did not set `DATABASE_URL` or `DIRECT_URL` in the Prisma child environment.
- **10:09:04** — Prisma output stated `Environment variables loaded from .env`, identified a database/endpoint (redacted), reported `17 migrations found in prisma/migrations` and `No pending migrations to apply`. The migration subprocess exited successfully. The enclosing repair script then failed while checking/cleaning the isolated test database, whose schema was not yet complete.
- **10:09:20–10:09:49** — A second ad-hoc command explicitly set both Prisma URLs to the isolated test database. It applied the remaining checked-in migrations there; its separate fixture-cleanup assertion failed and was subsequently corrected. This command is not evidence that the earlier command used the test database.
- **11:00:24** — A later, read-only Neon API metadata request mapped the workspace `.env` `DIRECT_URL` host to the production branch. It did not connect to the production database. No later production database connection was made in this work.

The original terminal output and command arguments are in the local Copilot session event log. This report omits credentials, connection strings, user paths, database names, endpoint hostnames, branch IDs, and API-key values.

## Root cause

The ad-hoc parent command loaded `.env.test` with Node's `--env-file`. That file supplied test-specific `CATALOG_TEST_*` values, but not Prisma's `DATABASE_URL` and `DIRECT_URL`. The inline script spawned the Prisma CLI with the broad inherited `process.env` and omitted explicit datasource URLs. The Prisma schema uses `env("DATABASE_URL")` and `env("DIRECT_URL")`; when the child had neither value, Prisma's own dotenv resolution loaded the repository `.env`. Prisma's migration CLI uses the direct datasource URL where configured.

The test database identity guard protected its own Prisma-client calls, not the separate Prisma CLI child process. The repair command bypassed the guarded package flow and no boundary checked the child's final datasource environment before `migrate deploy`.

## Evidence classification

### Confirmed

- The working directory was the repository root on Windows.
- The exact migration command arguments were `migrate deploy --schema prisma/schema.prisma`.
- The Prisma child received `env: process.env`, with no explicit `DATABASE_URL` or `DIRECT_URL` override.
- Prisma explicitly reported loading `.env`, reported 17 migration directories, and reported no pending migrations. Its subprocess exited with status 0.
- A later Neon API metadata-only lookup confirmed that the workspace `DIRECT_URL` hostname belonged to the configured production branch. The workspace `DATABASE_URL` hostname was not mapped to a direct read-write endpoint in that project.
- No migration application or application-row write was reported in the captured terminal output. The subsequent failure was in the local repair script's test-database fixture cleanup.

### Strong inference

The migration CLI reached the PostgreSQL migration-engine path using the workspace datasource configuration, and the reported datasource endpoint is consistent with the production `DIRECT_URL`. Since the CLI reported no pending migrations, its output provides no evidence that migration SQL ran. The later endpoint mapping strongly indicates that the connection was to production; this is treated as a production-connection incident, not as proof that production was unaffected.

### Unknown

- The session did not capture PostgreSQL statement logs or a complete database audit trail for this invocation.
- The output cannot prove whether Prisma performed any `_prisma_migrations` metadata operation, lock operation, or other database-side housekeeping before reporting no pending migrations.
- No application-row write was reported, but the absence of a full statement log means the session cannot independently establish that no database state changed.

## Impact and limitations

**Confirmed impact:** a migration deployment process ran with production `DIRECT_URL` available through workspace dotenv resolution and reported that all local migrations were already applied. No migration SQL execution was reported.

**Not confirmed:** production being unaffected, absence of migration-ledger metadata changes, or absence of all writes. Do not infer these conclusions from “No pending migrations to apply.”

No production repair, reset, rollback, migration, or follow-up database query was run by this work. Production credentials were not copied into this report. The integration suite was later run only against independently verified isolated test databases; the earlier measured catalog benchmark was synthetic.

## Corrective and preventive measures

- Test commands now parse only the ignored `.env.test`; missing, malformed, stale, or mismatched settings fail before any child process.
- The test configuration requires distinct `CATALOG_TEST_DATABASE_URL` and `CATALOG_TEST_DIRECT_URL` settings for the same dedicated database. Both hosts are checked against Neon branch/endpoint metadata and each connection independently verifies project, branch, and database identity through SQL.
- Production branch identity, unknown endpoint hosts, stale migration history/schema, conflicting inherited `DATABASE_URL`/`DIRECT_URL`, and a direct URL on the production branch fail closed.
- The command wrapper verifies both database identities and schema state before spawning tests or migration preparation. Prisma children receive a minimal allowlisted environment with explicit test `DATABASE_URL` and `DIRECT_URL`; they do not inherit workspace secrets or `NODE_OPTIONS`.
- The direct preparation and integration entry points repeat configuration and identity validation. `connectCatalogTestDatabase` requires the configured direct URL and verifies the pair before opening the test client.
- Added synthetic regression tests prove that rejected configurations do not call the injected subprocess launcher.
- The existing `.env.test` is unchanged. It points at a stale schema and lacks `CATALOG_TEST_DIRECT_URL`, so guarded package commands stop before connecting. The repository owner must authorize a new disposable test database and update only the private local file as described in [README.md](../README.md#database-backed-catalog-tests).

## Owner-only read-only review

Use the Neon Console with an authorized read-only account; do not run `migrate deploy`, write queries, resets, repairs, or rollbacks. First select the production project/branch and inspect its query/compute logs for **2026-12-03 10:08:45–10:09:10 UTC** (13:08:45–13:09:10 at UTC+3). If complete statement logs exist, identify the client/session and determine whether any DDL/DML or ledger changes occurred. If the provider has no retained statement logs, record that limitation rather than inferring no writes.

If a separately authorized read-only PostgreSQL session is needed, use a read-only role and transaction:

```sql
BEGIN READ ONLY;
SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count
FROM public."_prisma_migrations"
ORDER BY started_at, migration_name;
ROLLBACK;
```

Compare the returned migration names/checksums and completion state with the checked-in migration history, and ask the database owner to inspect any entry with a start time near the incident window. This query cannot by itself prove the absence of every metadata write; combine it with retained provider statement logs if available. Do not send query output containing credentials or customer data into chat.

## Release status

Owner review of production logs/ledger state remains mandatory. A credential-free local Linux Netlify packaging build has now succeeded and measured the handler below the documented uncompressed limit, but site-specific runtime settings and provider-hosted preview packaging/routing remain unverified. The release remains **NOT READY** until the incident uncertainty is resolved; the owner must also confirm the Netlify runtime override and decide whether a credential-free deploy preview is required to validate site-specific packaging and routes.
