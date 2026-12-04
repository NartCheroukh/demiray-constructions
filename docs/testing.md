# Testing

## Local checks

```powershell
npx prisma validate
npm run lint
npm run typecheck
npm test
npx prisma generate
npm run build
```

The default test command runs TypeScript tests serially. Its conditional skips are itemized below; a skipped database test is not evidence that the database workflow passed.

## Database-backed tests

Catalog and EUR-pricing integration tests require separate `CATALOG_TEST_DATABASE_URL` and `CATALOG_TEST_DIRECT_URL` entries in ignored `.env.test`. The command wrapper validates the test file and inherited values, verifies both endpoints and identities, then launches a child with explicit test-only database variables. Neon checks validate project, test branch, production branch, endpoint, TLS, database identity, migration ledger and empty application tables before writes. The connector repeats pair verification before returning a client. The integration runner is serial. Do not bypass these checks or substitute the production branch.

The full setup and safe local alternative are in `README.md` under “Catalog workbook preview”. Preparation requires a newly created empty database. It verifies both URLs and the empty schema before spawning Prisma, stages the first migrations in a temporary directory, supplies only reviewed prerequisites for the historical safety-category migration, applies the complete unmodified repository history, and removes only exact migration fixtures after strict identity checks. Prisma children receive explicit verified test URLs in a minimal environment. It does not use `db push`, reset a schema, or weaken migration preconditions. `npm test` does not load `.env.test`, so database tests are intentionally skipped in that command. Set `CATALOG_STRESS_ROLLBACK=1` only when intentionally including the guarded 520-row rollback scenario; the wrapper forwards only this exact opt-in.

### Conditional test inventory

| Test | Skip condition | Result in this review |
| --- | --- | --- |
| `bulk SKU suggestions and EUR prices change only verified rows and preserve everything else` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `applies more than 100 ready rows in groups that keep each product with its variants` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `creates idempotent inactive product drafts and preserves variant SKU and EUR price` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `stages workbooks idempotently and assigns product and variant SKUs atomically` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `real workbook drafts retain edits, apply approved prices and roll back` | Database URL and `CATALOG_WORKBOOK_FIXTURE` required | Passed in the guarded isolated integration run. |
| `concurrent starts reuse a durable active status and cannot create duplicate runs` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `fully rolls back large combined changes` | Database URL and `CATALOG_STRESS_ROLLBACK=1` required | Passed separately with the opt-in at 520 rows. |
| `approved fuzzy and manual identities apply independent fields by ID and roll back safely` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `independent price survives SKU and category warnings but competing price rows are blocked` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `normalizes a safe SKU assignment and rolls it and its price back together` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `a SKU claimed after combined approval prevents both changes` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `approved product SKU change preserves a sibling variant plan` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `approved run: plan, conflicts, concurrency, connection loss, idempotency, report and rollback` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run; verified both global-SKU triggers were re-enabled. |
| `preserves a later price change after atomic SKU and price update` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `combined SKU and EUR price are rolled back together` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `direct database edits after approval block affected rows without blocking a safe row` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `manual price before the import is shown for approval; a manual change after approval is protected` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `processes a 520-row workbook in small steps and ignores a second upload of the same file` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `writes manual and workbook EUR prices atomically without changing legacy prices` | `CATALOG_TEST_DATABASE_URL` absent from the ordinary unit-test process | Passed in the guarded isolated integration run. |
| `enforces the workbook row limit on generated files` | `CATALOG_STRESS_READER=1` required | Ran with the opt-in; passed across 100–10,000 generated rows. |
| `checks the supplied real workbook and a reordered copy` | Existing file at `CATALOG_WORKBOOK_FIXTURE` required | Ran with only the fixture path supplied; passed. |

All 19 database-dependent cases passed on the newly provisioned isolated test database. The serial integration run passed 18 cases; the separate 520-row rollback opt-in passed the remaining case. The tests cover linked products and variants, unmatched records, historical version snapshots, SKU uniqueness, estimated and verified EUR prices, workbook import/export, approvals, concurrency, and rollback. The two workbook-only opt-ins also passed.

A guarded read-only preflight of the original target independently verified the Neon project, non-production test branch, endpoint, database identity, and existing tables. It found four missing columns: `Product.eurPriceEstimate`, `Product.eurPriceEstimateMetadata`, `ProductVariant.eurPriceEstimate`, and `ProductVariant.eurPriceEstimateMetadata`. The database had no `_prisma_migrations` ledger, so its schema was provisioned outside the checked-in migration history; `20261130130000_estimated_eur_prices/migration.sql` exists in the repository. This is stale test provisioning, not a missing repository migration. Without the ledger, the exact historical applied-migration set cannot be recovered. The original target was not repaired or written to.

A fresh database, `demiray_phase3_20261203c_test`, was created on the independently verified non-production test branch. The checked-in migration history, including the data-dependent safety-category migration, was applied without `db push`; only exact temporary prerequisites were seeded and removed after identity checks. The standard test guard verified the completed ordered migration ledger and empty application tables before and after the integration run. The old `.env.test` remains unchanged and still targets the stale database; after owner authorization, configure both test URLs and the expected identity for a new disposable database before using the package scripts.

The production connection incident, root cause, evidence classification, owner-only read-only review steps, and release status are documented in [the incident report](./incident-report-2026-12-03-production-migration-check.md). The workspace `DIRECT_URL` mapped to the production branch. Prisma reported no pending migrations; its captured output does not establish that production was unaffected or rule out migration-ledger metadata side effects. No further production database connection was made.

Phase 4 adds nine synthetic environment-isolation regression tests. They cover missing/malformed configuration, stale schema rejection, workspace production URL inheritance, production direct endpoint paired with isolated pooled URL, mismatched database names, unverified host/branch identities, unsafe environment-loading order, and a valid isolated configuration with independently checked pooled/direct Neon endpoint identities and minimal child variables. Rejected cases assert the subprocess callback was not invoked. No production connection was used for these tests.

The current ignored `.env.test` is intentionally unchanged and lacks `CATALOG_TEST_DIRECT_URL`; guarded integration and preparation commands stop before network access. The previously completed 19-case integration run and separate 520-row rollback test remain valid evidence from Phase 3, but are not rerun until the owner authorizes a fresh disposable database and updates the local test configuration.

## GitHub Actions

The CI job runs Prisma validation, ESLint, TypeScript, unit tests, Prisma Client generation, and a production build. It has no production credentials, database service, migration, or deployment step.
