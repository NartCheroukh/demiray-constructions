# DEMİRAY E-Commerce Platform

Production-oriented e-commerce and admin platform for DEMİRAY.

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- PostgreSQL
- Prisma ORM
- Auth.js / NextAuth
- Zod
- Recharts

## Quick start

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and update values.
3. Start PostgreSQL and create database.
4. Run `npx prisma generate`
5. Run `npx prisma migrate deploy`
6. Run `npm run db:seed`
7. Start dev server: `npm run dev`

## Project notes

This is a foundation for a real e-commerce deployment, with storefront, catalog, auth, admin routes, quotes, carts, and analytics structure ready for extension.

## SKU rollout

Deploy the SKU schema migration, then inspect the read-only catalog report:

1. `npx prisma migrate deploy`
2. `npx tsx prisma/preview-sku-migration.ts`
3. Resolve category-prefix collisions in **Admin → Kategoriler** and rerun the preview.
4. After category-prefix conflicts are resolved and the proposed assignments are reviewed, run `npx tsx prisma/preview-sku-migration.ts --apply` to assign codes only to products/variants that have no SKU.

Existing product and variant SKUs are never rewritten by the bulk updater. Existing duplicate SKUs are reported and preserved; newly generated codes avoid them.

## Catalog workbook preview

**Admin → Excel Yönetim Sayfası** accepts a single-sheet workbook up to 5 MB with `ÜRÜN KODU`, `ÜRÜN ADI`, and `TOPLAM` in columns C, D, and N. Multi-sheet imports, populated columns after N, and creating new products from drafts are not yet supported; unsupported workbooks are rejected rather than silently truncated. It stores original source cells and editable rows as drafts; product rows with a missing SKU are reported for review. Re-uploading identical bytes under the same validation version reuses the existing draft rather than replacing edits. Older drafts must be re-uploaded to use the current validation rules.

Verified EUR prices are stored separately as Decimal on products and variants. Legacy prices and their currency are not converted or overwritten. A variant of a non-EUR legacy product requires its own verified EUR price; a product in quote-only mode remains quote-only. The legacy product editor and bulk price tool modify legacy fields, not verified EUR prices. EUR price changes and supported import rollbacks are recorded in price history. Review both catalog migrations before deployment, and apply them to a dedicated test database first.

### Workbook checks, bulk SKU assignment and EUR import

Upload-time checks flag: duplicate SKUs in the file, missing names, **blank N cells** (`Fiyat eksik`), unreadable or invalid prices, **stale totals** (N differs from the sum of its F–M components) and **SKUs that exist in the catalog under a differently named item** (the row stays unmatched and names the conflicting item). A SKU match is only trusted when the workbook name and the catalog name agree; the server re-checks this when prices are applied.

The workbook must declare EUR in its F or N header, and the N header or cell format must also identify its price as EUR. Cached arithmetic and `SUM` formulas are checked against their dependencies; unsupported, stale, unreadable, circular or mixed-TRY/EUR formulas are held for review. This is not a general Excel calculation engine: files should also be checked and recalculated in Excel before upload.

The Excel management wizard provides upload and validation, analysis, per-row preview (current/new SKU, current/new EUR, action, reasons and conflicting records), explicit confirmation, step-by-step apply, and a result report (also downloadable as CSV). Nothing changes before confirmation. Conflicting SKU and unmatched rows are left for review. A row with a missing or invalid price can still receive a separately verified SKU; its price is not applied. The errors filter includes such price warnings as well as conflicts.

Apply runs in small steps from the browser so it fits serverless time limits. The approved preview is fingerprinted and is rejected if the plan changes before approval. Each step re-validates rows on the server. An interrupted run can be resumed from the same browser tab. Each run has an ID stored in the audit log (`catalog_import_run_*`); results are `Uygulandı`, `Değişmedi`, `Atlandı`, `Çakışma / inceleme`, `Katalogda yok`. Re-running the same file does not create duplicate price history for unchanged values.

1. SKU assignment happens only when the exact product name is unique in the catalog, the category agrees, and nothing else competes for the product or the SKU. Replacing any populated SKU, including an existing code, requires separate confirmation; the old and new values are shown in the preview.
2. EUR prices are written only for rows whose SKU, name and N value are verified, with price history; unchanged prices create no history. Legacy TRY prices are never converted or modified, and missing prices never clear existing values.
3. If both SKU and EUR price change, SKU and price are applied in separate steps. The price step verifies the versions recorded by this run after the SKU update, so later edits are not overwritten. If a price step fails, the SKU remains and the run can be retried. Three observed category spelling errors are normalized explicitly, without changing catalog categories; other mismatches remain in review.

**İşlem Geçmişi** lists runs. A rollback is previewed first and requires confirmation; it checks current values, later audit/history, and the recorded PostgreSQL row version before reverting, and records `ROLLBACK` price history. When both SKU and price were applied for the same row, they are reverted together or both retained; a partially applied SKU can be reverted alone. Older runs without recorded versions cannot safely be resumed or rolled back by this flow; review them manually. PostgreSQL `xmin` detects ordinary direct database updates, including a change back to the original value, but it is not a permanent revision identifier: restores, table rewrites, freezing and transaction-ID wraparound require separate review. Do not rely on it as a long-term guarantee against all direct writes.

Before and after a rollout, capture and compare full snapshots (read-only; writes local CSV files only):

```
npx tsx prisma/price-snapshot.ts --out before.csv
npx tsx prisma/price-snapshot.ts --compare before.csv --out report.csv
```

The comparison lists every product and variant with its SKU, TRY and EUR values before and after, and exits with code 2 if a TRY price, name, category, stock, active flag, currency, image count or record count changed or an EUR price was removed. Admins can also download the current state from the overview tab (`/api/admin/catalog-report`). The overview shows how many active products still have no EUR price; the storefront shows "Fiyat İçin Teklif Al" for them, so that number should be zero (or intentional) before going live.

Run the database tests only against a disposable loopback database whose name ends in `_test`:

```
CATALOG_TEST_DATABASE_URL=postgresql://user@127.0.0.1:5432/example_test npx tsx --test --test-concurrency=1 lib/*.integration.test.ts
```

### EUR schema rollout

The `20261120100000_catalog_import_staging` and `20261120120000_eur_sale_prices` migrations must be included in the deployed revision. The latter adds nullable EUR prices to products and variants and nullable EUR audit fields to price history; it does not backfill or overwrite existing prices.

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

Run all unit tests with `npm test` (database tests are skipped without `CATALOG_TEST_DATABASE_URL`; they must run serially). Run parser tests with `npx tsx --test lib/catalog-workbook.test.ts`.
The staging integration test runs only when `CATALOG_TEST_DATABASE_URL` names a dedicated loopback PostgreSQL database ending in `_test`: `npx tsx --test lib/catalog-import-staging.integration.test.ts`.
