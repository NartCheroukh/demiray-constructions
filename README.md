# DEMİRAY E-Commerce Platform

Storefront and administration platform for Demiray's construction-material catalog and commercial workflows.

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- PostgreSQL
- Prisma ORM
- Auth.js / NextAuth
- Zod
- Recharts
- Netlify Functions and Blobs for deployment and media storage
- DeepL for optional, quota-limited storefront translations

## Quick start

Use Node.js 22 as specified by `.nvmrc`. The following database commands are for a newly created local development database only. Never point them at production or a database containing data you cannot safely change.

1. Install dependencies: `npm ci`
2. Copy `.env.example` to `.env`; keep `DATABASE_URL` and `DIRECT_URL` pointed at the local development database.
3. Start PostgreSQL and create the local database.
4. Generate Prisma Client: `npx prisma generate`
5. Apply the checked-in migrations to that local database: `npx prisma migrate deploy`
6. Optionally seed the local development database: `npm run db:seed`
7. Start the loopback-only dev server: `npm run dev` (binds to `127.0.0.1`).

## Project notes

The application includes a storefront, authenticated administration, catalog and pricing workflows, quote and project inquiry handling, translations, and proforma document generation. The cart does not create orders: there is currently no storefront checkout or payment integration. Existing orders are managed through administrative workflows. Deployment requires environment-specific review, a verified database target, and an approved migration and recovery process; this README does not certify production readiness.

## Engineering documentation

- [Architecture and system diagrams](./docs/architecture.md)
- [Local development and validation](./docs/development.md)
- [Database safety and schema](./docs/database.md)
- [Business rules](./docs/business-rules.md)
- [Deployment](./docs/deployment.md)
- [Integrations](./docs/integrations.md)
- [Testing](./docs/testing.md)
- [Known technical debt and audit findings](./docs/technical-debt.md)
- [Engineering review and validation report](./docs/engineering-review.md)
- [Contribution guidance](./CONTRIBUTING.md)
- [Security policy](./SECURITY.md)
- [Proforma document reference](./docs/proforma-invoice-reference.md)
- [DeepL translation setup](./docs/deepl-translation.md)

## SKU rollout

Deploy the SKU schema migration, then inspect the read-only catalog report:

1. `npx prisma migrate deploy`
2. `npx tsx prisma/preview-sku-migration.ts`
3. Resolve category-prefix collisions in **Admin → Kategoriler** and rerun the preview.
4. After category-prefix conflicts are resolved and the proposed assignments are reviewed, run `npx tsx prisma/preview-sku-migration.ts --apply` to assign codes only to products/variants that have no SKU.

Existing product and variant SKUs are never rewritten by the bulk updater. Existing duplicate SKUs are reported and preserved; newly generated codes avoid them.

## Catalog workbook preview

**Admin → Excel Yönetim Sayfası** accepts XLS, XLSX, XLSM and CSV files up to 4 MiB, 50 sheets and 10,000 rows total. Legacy XLS parsing uses the maintained SheetJS 0.20.3 distribution; macros are never executed. CSV supports UTF-8 and BOM-marked UTF-16 LE with comma, semicolon or tab delimiters; ambiguous numeric prices and rows with inconsistent column counts remain for manual review, and SKU text retains leading zeros. The lower upload limit leaves room for Netlify's binary request encoding; it is not a guarantee that every file below the limit fits the execution or memory limits. Password-protected workbooks cannot be read. XLSM macros are never executed. The archive content type must match the extension. Headers are detected by name within the first 50 rows, irrespective of column order; unknown or ambiguous identifiers open manual mapping, where an administrator can explicitly skip an unrecognized sheet. A mapping template can be saved in the current browser. SKU-only and name/price files are accepted. Merged category cells retain their values only within the merge. Selected source cells, their formulas and the source sheet/column mapping are stored with drafts; unrelated columns are not imported. An administrator may explicitly create an unmatched row as an inactive product draft, after choosing its category, SKU and sale unit; optional variant creation requires a separate product SKU. The draft has no generated image and is not published. Created SKU and EUR price values are audited and price history is recorded. Re-uploading identical bytes and mapping under the same validation and matching versions reuses the draft. Existing v4/v5/v6 drafts remain usable under their original validation; re-upload to use current rules, but prior draft edits are not copied.

Verified EUR prices are stored separately as Decimal on products and variants. Legacy prices and their currency are not converted or overwritten. A variant of a non-EUR legacy product requires its own verified EUR price; a product in quote-only mode remains quote-only for confirmed sales. The legacy product editor and bulk price tool modify legacy fields, not verified EUR prices. EUR price changes and supported import rollbacks are recorded in price history. Review catalog migrations before deployment, and apply them to a dedicated test database first.

Estimated EUR prices are stored in separate nullable estimate and provenance fields on products and variants. Cards, details and variant options display “Fiyat / <unit>”. Product details explain that price and stock require confirmation. The product detail page allows adding a quantity to the cart for a quote. A quote-v1 unit snapshot records the requested unit and variant, never the estimated price. These lines require price and availability confirmation and are excluded from confirmed totals. A cart containing them can be submitted for a quote only. Checkout never turns an estimate into a purchase.

Products with a sale unit other than `adet` can display a verified price but cannot be added to or updated in the cart. Their existing stock numbers are not shown as quantities or availability in the new sale unit.

### Workbook checks, bulk SKU assignment and EUR import

Upload-time checks flag duplicate SKUs, missing names, blank totals, unreadable or invalid prices, stale cached formulas and SKUs belonging to differently named catalog items. Simple letter-prefix/numeric SKU formatting errors are normalized before collision checks; the original SKU remains visible. Matching compares normalized words, spelling edits, numeric/model tokens, variant names, brand and candidate separation. Attached measurement units (such as `50kg`) are separated, and the standalone conjunction `ve` is ignored. Three spelling edits are allowed only with at least four words, two exact word matches including one of at least five letters, and stronger candidate separation; numeric and model tokens must still match exactly. Only unique high-confidence matches are proposed automatically; ambiguous or conflicting matches require review.

The total must declare EUR in its heading or format, or have identified TL price and EUR conversion columns. Unverified currency is held for review. When rate headers and a parameter row are identifiable, differing components are held for review. Cached arithmetic and `SUM` formulas are checked against their dependencies; unsupported, stale, unreadable, circular or mixed-TRY/EUR formulas are held for review. Even a verified cached result may be outdated, so the preview warns administrators. This is not a general Excel calculation engine: files should also be checked and recalculated in Excel before upload.

The Excel management wizard provides upload and validation, analysis, per-row preview (matched product/variant, confidence, reasons, current/new SKU and EUR, field actions and conflicts), explicit confirmation, SKU-only / price-only / combined runs, and a downloadable report. An administrator can explicitly confirm a different product or variant in the draft editor. An administrator may also explicitly approve a positive, corrected EUR price there; the audit records the approved draft and the original source remains unchanged. Subsequent draft edits require renewed approval. Catalog changes from import runs wait for explicit run confirmation; the separately confirmed inactive-product-draft action creates only an unpublished draft. Duplicate SKU conflicts require manual review; a missing or invalid price does not prevent a separately verified SKU. An entered unit must match the product's sale unit before a price is applied, including manually approved prices; pack quantities are not converted. Blank units never overwrite the existing unit.

Apply runs in small steps from the browser to limit serverless execution time; database latency and catalog size still need to be measured against the deployment timeout. SKU and combined SKU/price changes use serializable batches of at most 100 distinct products, with set-based updates and bulk history and audit writes. Sibling variants of one product are processed in separate steps. The approved preview is fingerprinted and is rejected if the plan changes before approval. Each step re-validates rows on the server. An unfinished run and its applied count are recovered from the audit and price history after refresh or a lost response. Only one unfinished run per import can be started. The browser drives the steps: closing it pauses the run until an administrator returns and resumes it; this is not a Netlify Background Function. Progress reflects applied rows, so records skipped after approval can leave the percentage below 100 until the final report. Each run has an ID stored in the audit log (`catalog_import_run_*`); results are `Uygulandı`, `Değişmedi`, `Atlandı`, `Çakışma / inceleme`, `Eşleşme bulunamadı`. A missing reliable match does not prove that the product is absent from the catalog. Re-running the same file does not create duplicate price history for unchanged values.

1. SKU assignment uses the approved product or variant ID and rechecks the match, catalog and draft versions, current SKU, and normalized SKU uniqueness. Replacing a populated SKU requires separate confirmation.
2. EUR prices use the same approved identity and a verified workbook total or an explicitly approved manual draft price; category discrepancies alone do not block price changes, and SKU conflicts require manual review. Competing price rows for the same target remain blocked. Legacy TRY prices are never modified, and missing prices never clear existing values.
3. If both fields change, SKU and price for each row are applied in one serializable transaction. A failure rolls back both; a newly conflicting or changed row is skipped rather than partially applied. Separately selected SKU-only or price-only changes remain independent.

**İşlem Geçmişi** lists runs. A rollback is previewed first and requires confirmation; it checks current values, later audit/history, and the recorded PostgreSQL row version before reverting, and records `ROLLBACK` price history. Rollback uses bounded serializable batches and bulk audit/history writes; database latency and catalog size still affect each step. When both SKU and price were applied for the same row, they are reverted together or both retained; a partially applied SKU can be reverted alone. Older runs without recorded versions cannot safely be resumed or rolled back by this flow; review them manually. PostgreSQL `xmin` detects ordinary direct database updates, including a change back to the original value, but it is not a permanent revision identifier: restores, table rewrites, freezing and transaction-ID wraparound require separate review. Do not rely on it as a long-term guarantee against all direct writes. Downloadable CSV reports neutralize formula-like cells; local machine-readable snapshot exports retain raw values.

Before and after a rollout, capture and compare full snapshots (read-only; writes local CSV files only):

```
npx tsx prisma/price-snapshot.ts --out before.csv
npx tsx prisma/price-snapshot.ts --compare before.csv --out report.csv
```

The comparison lists every product and variant with its SKU, TRY and EUR values before and after, and exits with code 2 if a TRY price, name, category, stock, active flag, currency, image count or record count changed or an EUR price was removed. Admins can also download the current state from the overview tab (`/api/admin/catalog-report`). The overview shows how many active products still have no EUR price; the storefront shows "Fiyat İçin Teklif Al" for them, so that number should be zero (or intentional) before going live.

Database tests require a dedicated empty `_test` database. The test runner reads only `.env.test`, requires separate `CATALOG_TEST_DATABASE_URL` (application/pooler endpoint) and `CATALOG_TEST_DIRECT_URL` (direct endpoint), verifies both independently against the actual database identity, and passes a minimal explicit environment to each child process. Workspace `DATABASE_URL` or `DIRECT_URL` values that conflict with the test pair cause immediate failure. For Neon, both endpoints must resolve to the configured non-production branch and database through Neon API metadata and SQL identity checks; a loopback forwarder to Neon is rejected. Do not use the test branch's existing `neondb`: it contains a production data copy.

To configure isolated testing safely:

1. In Neon Console, verify the project, the non-production test branch, and the production branch IDs/names. Stop if the test branch is default, protected, production, or not disposable.
2. Select the test branch explicitly and create a **new empty `_test` database**. Do not reset a branch or reuse the stale database. Obtain both its pooled and direct connection strings, for the same database and branch; use `sslmode=require&sslaccept=strict` and only `schema=public` if present.
3. Keep the existing ignored `.env.test` unchanged until the owner authorizes a replacement target. In a private local editor, configure `CATALOG_TEST_DATABASE_URL`, `CATALOG_TEST_DIRECT_URL`, and `CATALOG_TEST_NEON_DATABASE_NAME`, plus the Neon project/branch identifiers and a temporary project-scoped `NEON_API_KEY`. The application URL may use the pooler; the direct URL must not. Never copy secrets to chat or logs. Do not define `DATABASE_URL` or `DIRECT_URL` in `.env.test`; do not launch the command with conflicting inherited values.
4. With Node 22 and installed dependencies, run `npm run test:catalog:prepare` **once for the new empty database**. It verifies both endpoints and the empty schema before invoking Prisma. It applies the first migrations, inserts only reviewed temporary prerequisites for the historical safety-category migration, applies the complete unmodified history using an explicit child environment, then verifies and removes only exact migration fixtures. It refuses existing, stale, partially migrated, or otherwise unverified databases; it does not use `db push` or reset.
5. Run `npm run test:catalog:integration`. It verifies both endpoint identities, the full migration ledger, current schema, and empty application tables before launching the serial test process. Tests use synthetic records and the configured Excel fixture in the isolated database. To include the 520-row rollback scenario, set `CATALOG_STRESS_ROLLBACK=1` in the invoking shell; the guarded runner forwards only that exact opt-in.

For an isolated local PostgreSQL database, set both test URLs to local connections for the same empty `_test` database and configure its exact name in `CATALOG_TEST_NEON_DATABASE_NAME`. The same guard checks that each connection is loopback-only, reaches the expected database, and is not a forwarded Neon connection. Do not invoke the raw `tsx --test` command for database integration files; use the guarded package scripts.

The current ignored `.env.test` points at a stale schema and does not contain `CATALOG_TEST_DIRECT_URL`; both guarded package commands therefore fail before any database connection or child process. Obtain owner authorization for a newly created disposable database and update only the local ignored file using the procedure above.

### EUR schema rollout

The `20261120100000_catalog_import_staging`, `20261120120000_eur_sale_prices`, and `20261130130000_estimated_eur_prices` migrations must be included in the deployed revision. The latter two add nullable EUR pricing fields; the estimate migration does not backfill or overwrite confirmed prices.

1. Identify the development and production databases and their Neon branches explicitly. `DATABASE_URL` is used by the application; Prisma migration commands use `DIRECT_URL`. Check that each points to the intended database and schema without sharing credentials.
2. Review `npx prisma migrate status` and the actual schema on the target. Investigate unexpected pending or failed migrations and schema drift before proceeding; do not mark migrations as applied without verifying their effects.
3. Test the reviewed migrations and application queries against an isolated development database. Some older migrations require specific existing catalog data, so an empty database may not reproduce the target migration history.
4. Before production, obtain approval, verify a restorable backup, and recheck the target and pending migration list. Run `npx prisma migrate deploy` with the approved production `DIRECT_URL`, then check `npx prisma migrate status` and verify the storefront and admin pricing pages.

Do not use `prisma migrate reset` or `prisma db push` to resolve drift on a database containing data.

#### Preflight and recovery

- Confirm the Netlify production `DATABASE_URL` and `DIRECT_URL` point to the intended Neon project, branch, database and schema. Confirm the direct and pooled endpoints refer to the same branch. Never copy credentials into logs or documentation.
- Verify a restorable backup and retention window in Neon. Restore or preview it on a separate authorized branch and verify the data before approving the rollout. A branch copy is not a substitute for confirming recovery and retention. Check access controls before copying production data to a test branch.
- Rehearse the two migrations in order with one `prisma migrate deploy` process on an isolated branch based on production, after confirming its identity. Before and after, compare product, variant, image and price-history counts and verify representative SKUs, prices and images. Quiesce writes during the comparison or account for concurrent writes; stop on unexpected differences.
- At production deployment time, quiesce writes, record counts and a recovery point, confirm the two pending migrations and their SQL, and obtain explicit approval. Stop other migration jobs and run one `prisma migrate deploy` process with Prisma advisory locking enabled. Verify the migration status, schema and the same counts, then check the storefront and admin pricing workflow before reopening writes. If deployment fails, stop and investigate the recorded migration status and actual schema; do not blindly retry or mark a migration as applied.
- Do not roll back by dropping the new columns: they may contain prices or audit data. If recovery is required, stop writes and involve the database owner. Preview the selected snapshot or point in time on a separate branch, assess all databases on the affected branch and any writes since the recovery point, and obtain explicit restore approval. Neon point-in-time restore is subject to the branch type and history window; restoring a branch replaces its data and schema. Reconcile any subsequent writes and verify data and application behavior before resuming service. See [Neon backup and restore](https://neon.com/docs/guides/backup-restore).
- For a custom-format PostgreSQL archive, verify its checksum and use a `pg_restore` version compatible with the source server. Restore first into a newly created, verified empty database on an isolated branch using `pg_restore --exit-on-error --no-owner --no-acl --dbname=<target> <archive>` with connection credentials supplied securely through the environment. Compare counts and integrity before planning an approved production recovery. These flags do not restore ownership or ACLs; PostgreSQL global roles and external image blobs require separate recovery and verification. Do not restore over an existing production database without a separately approved recovery plan.

The overview can export a formula-safe XLSX catalog containing product and variant names, SKUs, EUR prices and active status; CSV reports remain available for previews, run results and full snapshots.

Run unit tests with `npm test` (database integration tests run only through the guarded scripts and require both configured test URLs). Run parser and XLS export tests with `npx tsx --test lib/catalog-workbook.test.ts lib/catalog-xlsx-export.test.ts`.
