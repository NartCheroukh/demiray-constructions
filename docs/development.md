# Local development

## Prerequisites

- Node.js 22 (see `.nvmrc`)
- npm and the checked-in `package-lock.json`
- PostgreSQL for application routes that read or write data

## Setup

1. Copy `.env.example` to `.env`.
2. Keep `DATABASE_URL` and `DIRECT_URL` pointed at a newly created local development database. Do not use production connection strings for local development.
3. Start PostgreSQL and create the local database.
4. Install and generate the client:

   ```powershell
   npm ci
   npx prisma generate
   ```

5. Apply migrations and optionally create development seed data:

   ```powershell
   npx prisma migrate deploy
   npm run db:seed
   ```

   These commands are only for a local development database. Verify the target before any database command. Never run seed, schema push, reset, or migrations against production from a developer shell.

6. Start the server:

   ```powershell
   npm run dev
   ```

The development server binds to loopback (`127.0.0.1`). Optional DeepL and email settings are documented in `docs/integrations.md`. The `.env.example` values are placeholders for local-only setup and are not deployable secrets.

## Common checks

```powershell
npx prisma validate
npm run lint
npm run typecheck
npm test
npx prisma generate
npm run build
```

Do not run two Next.js builds or dev servers against the same `.next` directory. `next.config.mjs` supports a separate `NEXT_BUILD_DIR` when isolation is needed.

## Database connectivity

In development, Next.js resolves each variable from the inherited process environment,
`.env.development.local`, `.env.local`, `.env.development`, then `.env` (first value wins).
The application client uses `DATABASE_URL`; Prisma tooling can use `DIRECT_URL`.
`.env.test` is not loaded by `next dev` and must never be copied over the application URLs.
Restart the development server after connection settings change: the shared Prisma client
survives hot reloads.

For Neon URLs only, the runtime client supplies `connect_timeout=15` when the URL has no
explicit connection timeout, allowing time for compute activation. Explicit timeouts,
database identities, SSL options, and `DIRECT_URL` are unchanged. This does not fix a
disabled endpoint, invalid credentials, certificate problems, or a persistent network outage.

When diagnosing a failure, inspect only sanitized URL metadata, resolve the endpoint's DNS,
test TCP port 5432, verify PostgreSQL TLS negotiation and certificate validation, and check
Neon endpoint/branch metadata. Verify the actual database, project, and branch with a
read-only SQL transaction before treating any target as isolated. Never print complete
connection URLs, passwords, API keys, or raw provider errors.

The root layout retries locale reads once after 250 ms only for recognized temporary Prisma
connection failures. If the retry fails, it logs an allowlisted error kind and renders an
explicit temporary-service notice instead of the database-dependent header, footer, or page.
It does not invent enabled locales, serve stale private content, or bypass authentication.
Healthy requests retain active-locale filtering, cookie selection, stored translations,
and text direction; the offline proforma demo still skips these database reads. Schema,
credential, certificate, and application errors are not swallowed. A layout-rendered notice
is HTML, not an HTTP 503 guarantee; deployment health checks must test database readiness
separately rather than interpreting any HTTP 200 response as database health.

## Test database boundary

`npm test` runs unit tests and skips database integration tests. Guarded catalog scripts require both `CATALOG_TEST_DATABASE_URL` and `CATALOG_TEST_DIRECT_URL` in the ignored `.env.test`, reject conflicting inherited Prisma URLs, verify both database identities, and start child processes with explicit test-only variables. They can create and delete synthetic records only after checking the isolated schema. Read the database-test procedure in `README.md` before configuring or running them. Never use the production branch, a database containing copied production records, or an unverified connection. Do not execute the raw integration test files outside the guarded runner.

GitHub Actions uses an inert loopback URL and does not receive database credentials, DeepL keys, email tokens, or deployment secrets.
