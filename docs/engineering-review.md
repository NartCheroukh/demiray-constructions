# Engineering review

- Review date: 2026-12-03
- Baseline: `5a2168123b010081fbf9ae3e17a73db6d4864bf0`
- Working branch: `engineering/long-term-transformation-20261203`
- Scope: application source modules, runtime imports, database access patterns, selected authorization and public API boundaries, Prisma schema, tests, build configuration, dependencies, and engineering documentation.

This is a bounded engineering review, not a certification of production readiness or a substitute for a full operational security assessment. No changes were committed, pushed, merged, or deployed to Netlify. During database setup, an ad-hoc `prisma migrate deploy` child lacked explicit datasource URLs and loaded the workspace `.env`; later read-only Neon API metadata mapped the resolved `DIRECT_URL` endpoint to the production branch. Prisma reported no pending migrations. That output does not prove that no database-side metadata operation occurred or that production was unaffected; this remains a release blocker. The chronology and owner-review procedure are in [the incident report](./incident-report-2026-12-03-production-migration-check.md).

## Assessment

The current Next.js App Router application is appropriately kept as a modular monolith for the repository's present shape. Catalog matching/import, pricing, translation, media, project submission, and proforma behavior already have domain-focused modules. A broad physical reorganization or service split is not justified by measured constraints.

The implementation has substantial commercial safeguards, including explicit catalog-import approval, confirmed-versus-estimated EUR pricing, guarded isolated database tests, authorization checks on protected server operations, and immutable proforma snapshots. The remaining risks include the conditional absence of storefront checkout, mixed `Float`/`Decimal` money representations, a confirmed-price identity exception, serverless-local public submission rate limits, broad HTTPS image hosts, and the production-target migration-command incident documented below. The old `.env.test` also still points to a stale test database even though fresh isolated databases have now been provisioned and tested.

## Changes made

- Bounded public project-review JSON reads to 10,000 bytes, including requests without `Content-Length`; oversized bodies return 413. Added tests for missing length, exact limit, and over-limit input.
- Applied the compatible, non-forced `cross-spawn` lockfile update from `7.0.6` to `7.1.2` to resolve the baseline dependency advisory.
- Added read-only GitHub Actions validation with an inert loopback database URL and no production credentials, migrations, or deploy step.
- Reworked the README's quick start and project notes to state local database safety and the lack of storefront checkout, and added engineering documentation links.
- Added architecture diagrams, database/development/testing/integration/deployment/business-rule guidance, security and contribution policies, an evidence-based technical-debt register, and a proposed modular-monolith ADR.
- Replaced unsafe property access on `unknown` translation errors with guarded metadata extraction and focused malformed-error tests.
- Added explicit result types to catalog SKU/EUR steps, removing 12 type assertions; removed an unused Prisma-script import.
- Changed catalog version checks from three queries that read every product and variant to one join scoped to rows in the selected import. Added a focused test for linked and unmatched version rows.
- Strengthened the isolated Neon test guard to report safe error kinds and reject schemas missing any of the four current EUR estimate columns before integration tests can write.
- Expanded repository Copilot instructions with source-quality, validation, security, and data-safety expectations.

## Phase 2 source-code audit (Phase 3 snapshot)

The source metric scope is non-test TypeScript/JavaScript under `app/`, `components/`, `lib/`, and `prisma/`; tests, declarations, generated output, and documentation are excluded. The same file selection and nonblank-line count were applied to the baseline commit and current worktree.

| Metric | Baseline | Final | Finding |
| --- | ---: | ---: | --- |
| Source modules | 195 | 196 | One net module added (`lib/request-body.ts`); the migration test guard stayed in its existing domain/test utility module. |
| Nonblank source lines | 19,673 | 20,011 | +338 lines, including bounded request handling, migration-safe test setup, database identity checks, error validation, and explicit result types; tests are excluded. |
| TypeScript assertion expressions (AST count, including `as const`) | 152 | 145 | Net reduction of 7; no broad cast cleanup was applied. |
| Non-null assertions | 35 | 35 | No blanket rewrite; strict type checking passes. |
| Explicit `any` type nodes | 0 | 0 | Strict TypeScript also passes, so no implicit-any diagnostics remain. |
| Runtime import cycles | 0 | 0 | Two apparent cycles were type-only and do not create runtime cycles. |

`tsc --noEmit --incremental false --noUnusedLocals` passes. It found one unused import in `prisma/link-downloaded-product-images.ts`, which was removed. No additional unused export was proven safe to remove; framework route, page, and action exports are intentionally externally reachable, and no exports were removed speculatively. The existing toolchain does not provide authoritative dead-export coverage.

No concrete duplicate business rule was identified: SKU/name normalization and sale-unit handling already use shared helpers, and `roundPrice` has one definition. Three Prisma imports under `components/store` are in server components, not client modules. Existing page data reads use parallel queries where appropriate. No further query change was justified beyond the version lookup described above: `catalogVersions` previously read all `Product` and `ProductVariant` IDs/versions on every snapshot. It now issues one import-scoped join, preserving the row/product/variant version maps needed by the import callers without scanning the full catalog. This is a structural query reduction (three statements to one); no runtime benchmark is claimed.

| Location | Original issue | Implemented change and verification |
| --- | --- | --- |
| `lib/catalog-bulk.ts:35` | Each import version snapshot read every product and variant in addition to import rows. | Replaced the three reads with one import-scoped join; `lib/catalog-bulk.test.ts` checks that row versions are retained and unmatched product/variant versions are omitted. Strict type checking, the database-free suite, and all 19 database-dependent cases pass; the isolated query benchmark is recorded below. |
| `lib/catalog-bulk.ts:17` | SKU/EUR step results relied on 12 `null as string \| null` assertions. | Added explicit result contracts and removed the assertions; strict TypeScript and `noUnusedLocals` checks pass. |
| `lib/translation-service.ts:19` | Error metadata was read from arbitrary thrown values through an unchecked cast. | Added guarded extraction for `Error`, message, status, and trace fields; focused tests cover null, string, `Error`, and malformed objects. |
| `lib/catalog-test-database.ts:139` | A stale isolated schema lacked four current EUR estimate columns and had no Prisma migration ledger. | Added exact migration-history checks, guarded empty-schema setup, temporary reviewed prerequisites for the data-dependent migration, post-migration fixture verification/removal, and four-column preflight. The full checked-in migration history and empty application tables were verified on a newly created isolated database. |
| `app/api/project-reviews/route.ts:25` | JSON bodies without `Content-Length` had no enforced streaming byte limit. | Added a 10,000-byte reader and 413 response; tests cover absent length, exact limit, and over-limit input. |
| `prisma/link-downloaded-product-images.ts:1` | An unused `readFile` import was outside the configured lint target. | Removed the import; `tsc --noEmit --incremental false --noUnusedLocals` passes. |

Largest source files by physical lines are `lib/i18n.ts` (2,605), `lib/proforma.ts` (490), `components/store/header-navigation.tsx` (473), `lib/catalog-workbook.ts` (451), and `app/admin/urunler/actions.ts` (406). Largest functions remain `HeaderNavigation` (396 lines, `components/store/header-navigation.tsx:78`), `TranslationEditor` (326, `components/admin/translation-editor.tsx:19`), `ProformaOfflineDemo` (271, `components/admin/proforma-offline-demo.tsx:90`), `HomePage` (265, `app/page.tsx:79`), `saveProductInternal` (249, `app/admin/urunler/actions.ts:114`), and `generateProformaPdf` (246, `lib/proforma-pdf.ts:38`). These functions were not split: line count alone did not establish a safe behavior-preserving boundary, and no measurable regression justified a broader refactor.

No coverage instrumentation is configured, so a percentage is not available. The final unit run is reported below. All 10 Mermaid diagrams in `docs/architecture.md` were checked against the implemented routes, persistence and service flows; the API body-limit and Prisma Client CI steps are represented accurately.

## Architecture and business findings

- **Storefront checkout:** no customer order-creation or payment callback exists. Cart actions validate purchasing eligibility but do not create orders. This is a launch blocker only if self-service purchase is a confirmed product requirement.
- **Monetary fields:** confirmed EUR catalog fields use `Decimal`; legacy product, order, and proforma amounts include `Float`. No schema change was attempted because a migration requires a complete data and rounding plan.
- **Price exception:** `lib/sale-currency.ts` contains one identity-specific confirmed price. It was preserved; changing it requires independent commercial verification and migration.
- **Order documents:** proformas use validated stored snapshots and PDF bytes. Historical values must not be reconstructed from current catalog or company settings.
- **Source organization:** no service extraction, dependency-injection framework, or broad module movement was introduced.

## Security and dependency review

- Protected admin operations use `requireAdmin`, which rechecks active status and role from PostgreSQL; the proxy is an additional navigation gate.
- The project-review route previously relied on an optional `Content-Length` header. The new bounded stream reader closes that gap.
- Project inquiry/review rate limiting is held in a process-local map and is not distributed across serverless instances. Treat it as best effort until a shared atomic control is selected and reviewed.
- The image remote pattern permits arbitrary HTTPS hosts. Next.js 16's optimizer blocks private IPs by default; this was not assessed as a confirmed internal-network SSRF. Inventory current image origins before narrowing the allowlist.
- No centralized Content Security Policy or general response-header policy was found; CSP requires compatibility review before introduction.
- Baseline `npm audit` identified `cross-spawn@7.0.6` through `cross-env` and ESLint. No application source call sites were found. The non-forced compatible lockfile patch to `7.1.2` resulted in zero advisories. This was an advisory match, not a confirmed application exploit.

## Phase 3 final validation

### Isolated database and safety

- The original test target lacked `Product.eurPriceEstimate`, `Product.eurPriceEstimateMetadata`, `ProductVariant.eurPriceEstimate`, and `ProductVariant.eurPriceEstimateMetadata`, and had no `_prisma_migrations` ledger. The checked-in migration `20261130130000_estimated_eur_prices` exists, so this was stale out-of-band test provisioning, not a missing migration. Its exact applied history cannot be recovered; the target was left unchanged.
- Created isolated test databases `demiray_phase3_20261203c_test` and `demiray_phase3_20261203d_test` on the independently verified non-production Neon branch. The current checked-in 17-migration history, including the safety-category data migration, was applied without `db push`. Exact temporary prerequisites were removed after identity checks.
- `prisma/prepare-catalog-test.ts` completed end-to-end on the fresh `...d_test` database. The guard then verified all 17 migrations in order, all four EUR estimate columns, and empty application tables. The `...c_test` database hosted the integration and performance checks; it was empty after cleanup, and both global SKU triggers were enabled.
- `.env.test` was intentionally not edited and still points at the stale target. Local users must retarget its test URL and expected database name before using the package scripts.
- **Production-connection incident:** one setup invocation accidentally omitted explicit URL overrides and ran `prisma migrate deploy` with the workspace `.env`. A subsequent read-only Neon metadata lookup confirmed that the workspace `DIRECT_URL` mapped to the production branch. Prisma reported “No pending migrations to apply”; no migration SQL or application-row write was reported. This session cannot independently rule out migration-ledger metadata side effects, and it cannot claim that production was never connected. No subsequent production connection was made. Treat owner review of this incident as a release blocker.

### Regression and safety tests

The database-free TypeScript run reported 101 passed, 19 skipped, and 0 failed. The skipped cases were the database-dependent catalog tests in that run; the generated workbook row-limit stress test and supplied workbook/reordered-copy test both passed with their opt-ins. All 19 database-dependent cases were subsequently run against the guarded isolated database: 18 passed in the serial integration run and the 520-row rollback case passed separately with its opt-in. There were no database integration failures. The dedicated legacy-duplicate fixture test also passed and asserted both global-SKU triggers were re-enabled. The inventory in [testing.md](./testing.md) lists each conditional database case and its result.

The import snapshot test covers linked products, linked variants, and unmatched rows. The synthetic performance run also verified that snapshot maps retain 495 linked product versions, 30 linked variant versions, and all 520 row versions while omitting unmatched product/variant versions.

### Measured performance

On the isolated Neon test database, a synthetic import of 520 rows (480 product links, 30 variant links, 10 unmatched) was measured over three runs. The baseline query shape returned 1,045 records across three queries (all 495 products, all 30 variants, and 520 import rows); median wall time was 510 ms. The scoped join returned 520 records in one query; median wall time was 185 ms. Median Prisma query-duration sums were 1,010 ms for the parallel baseline queries and 180 ms for the single query; sums are non-exclusive for the parallel baseline. These are measurements of one synthetic workload, not a production-scale guarantee. Memory usage was not measured.

The 520-row apply-and-rollback stress test measured workbook read 107 ms, matching 33 ms, preview 5,412 ms, apply 53,313 ms over 102 queries, and rollback 143,730 ms over 276 queries. This is baseline evidence for future tuning, not a before/after comparison.

### Final checks

| Check | Result |
| --- | --- |
| Prisma validation | Passed |
| TypeScript (`--noEmit --incremental false --noUnusedLocals`) | Passed |
| ESLint | 0 errors; 2 existing `<img>` warnings |
| Unit/workbook tests | 101 passed, 19 database-only skips, 0 failed |
| Guarded catalog integration | All 19 database-dependent cases passed, including the opt-in rollback case |
| Migration preparation | Passed end-to-end on a fresh isolated test database; 17 migrations verified |
| Production build | Passed with inert loopback DB URLs and separate `NEXT_BUILD_DIR`; temporary generated edits/output were removed |
| `npm audit` | 0 dependency advisories |
| Registry verification | 636 signatures and 132 attestations verified |
| Documentation/CI | 19 Markdown files, 10 Mermaid diagrams, relative links/fences, and CI YAML validated |
| Netlify packaging | Not verified by a local Next.js build; a provider-side deploy preview remains required |

The parent-directory lockfile warning from Turbopack did not prevent the local build. Build success is not evidence that Netlify server-handler packaging, runtime configuration, or provider secrets are correct.

### Dependencies and security

The only meaningful lockfile security update was `cross-spawn` `7.0.6` → `7.1.2`, reached through `cross-env` and ESLint (also present in the `@react-three/drei` dependency chain). The registry tarball URL, SHA-512 integrity, MIT license, Node `>=8` engine, and signature metadata were checked. No other dependency update was identified as meaningful. Zero npm advisories does not mean zero application vulnerabilities.

Outstanding application risks remain: checkout/payment callback is absent if self-service purchase is required; legacy `Float` monetary fields need a reviewed migration plan; one confirmed-price exception is identity-specific; public submission rate limiting is process-local; image optimization permits broad HTTPS hosts; and no centralized CSP/response-header policy exists. These findings are not mitigated by the dependency audit.

### Changed files and organization

No large React component or domain module was split: the audit found no justified behavior-preserving boundary. Touched non-test source files are `app/api/project-reviews/route.ts`, `lib/catalog-bulk.ts`, `lib/catalog-test-database.ts`, `lib/request-body.ts`, `lib/translation-service.ts`, `prisma/link-downloaded-product-images.ts`, and `prisma/prepare-catalog-test.ts`. Test files are `lib/catalog-bulk.test.ts`, `lib/catalog-run.integration.test.ts`, `lib/catalog-test-database.test.ts`, `lib/request-body.test.ts`, and `lib/translation-service.test.ts`.

The other changed files are `.github/copilot-instructions.md`, `.github/workflows/ci.yml`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `package-lock.json`, `prisma/migrations/migration_lock.toml`, `docs/adr/0001-modular-monolith.md`, `docs/architecture.md`, `docs/business-rules.md`, `docs/database.md`, `docs/deployment.md`, `docs/development.md`, `docs/engineering-review.md`, `docs/integrations.md`, `docs/technical-debt.md`, and `docs/testing.md`.

There are 29 changed paths: 11 tracked modifications and 18 new files. The tracked diff is 456 additions and 80 deletions; the new files contain 914 physical lines (1,370 additions across tracked and new files). The largest touched non-test source files are `lib/catalog-test-database.ts` (345 lines) and `lib/catalog-bulk.ts` (323 lines). The largest existing source modules and functions remain listed in the Phase 2 audit above; they were not refactored without a safe seam.

## Phase 4 incident review and permanent isolation

The production migration-check incident is classified as confirmed production-target process execution, with unknown database-side metadata effects. The captured CLI output says no migrations were pending and reports no migration SQL or application-row writes; it does not prove that no side effects occurred. The exact command, execution chronology, dotenv cause, evidence limitations, and owner-only read-only review are in the [incident report](./incident-report-2026-12-03-production-migration-check.md). No further production connection was made.

The previous package commands loaded `.env.test` with Node's `--env-file` and launched Prisma with inherited environment values. They now enter through `prisma/catalog-test-command.ts`, which parses only `.env.test`, rejects missing/malformed/stale or conflicting values, requires separate pooled and direct URLs, verifies both identities and schema state before starting a child, and gives that child an allowlisted environment with explicit test URLs. Preparation and integration entry points repeat the checks. The existing ignored `.env.test` was not edited; it lacks the required direct URL and both package commands were verified to stop at that missing key before network access or child-process invocation.

Nine synthetic environment tests cover missing and malformed configuration, stale schema rejection, workspace production URL inheritance, production direct endpoint paired with isolated pooled URL, mismatched database names, unknown endpoint, unsafe environment-loading order, and valid isolated pooled/direct identities with a minimal child environment. All rejected configurations assert no child invocation. Focused guard tests passed 11/11 (including existing Neon metadata tests). The allowlisted test child now forwards the 520-row rollback opt-in only when the invoking environment sets `CATALOG_STRESS_ROLLBACK=1`; the focused test verifies this path.

## Phase 4 validation and release evidence

| Check | Phase 4 result |
| --- | --- |
| Full unit suite | 108 passed, 21 skipped, 0 failed |
| Skip reasons | 19 database cases require guarded isolated credentials; one workbook stress test requires its opt-in; one workbook test requires the private fixture. All 19 database cases and the separate 520-row rollback test had passed in Phase 3, but are not rerun because current `.env.test` is stale and lacks the direct URL. |
| Environment-isolation tests | 9 new synthetic cases passed; 11/11 focused tests including existing Neon metadata tests |
| Guarded integration/preparation commands | Both fail closed on missing `CATALOG_TEST_DIRECT_URL`, before connecting or starting a child |
| TypeScript | `tsc --noEmit --incremental false --noUnusedLocals` passed |
| Prisma | Schema validation and Prisma Client generation passed with inert loopback URLs |
| ESLint | 0 errors; 2 existing `<img>` warnings in admin components |
| Next.js production build | Passed with inert loopback URLs and a separate output directory. Next.js modified generated TypeScript path files during the build; those generated edits and the temporary output were removed. |
| Dependency audit | `npm audit --audit-level=low`: 0 advisories |
| Documentation / CI | 16 Markdown files, 10 Mermaid blocks, 0 broken local links, balanced fences; CI YAML parsed successfully |
| Diff hygiene | `git diff --check` passed; no production data, deployment, commit, push, or merge operation was performed |

### Final before/after source metrics

The same scope and counting method as Phase 2 were rerun against the baseline and current worktree.

| Metric | Baseline | Current | Change |
| --- | ---: | ---: | ---: |
| Non-test source modules | 195 | 198 | +3 |
| Nonblank source lines | 19,673 | 20,273 | +600 |
| Type assertion expressions (AST count, including `as const`) | 152 | 148 | -4 |
| Non-null assertions | 35 | 35 | unchanged |
| Explicit `any` type nodes | 0 | 0 | unchanged |
| Runtime import cycles | 0 | 0 | no new cycle identified |

Strict TypeScript validation passes, so no implicit-`any` diagnostic remains. The added source is the bounded environment parser/child-environment builder, its guarded command wrapper, and direct/pool identity checks; the business catalog, SKU, price, inventory, and translation data were not changed. No coverage instrumentation exists, so coverage percentage is not measured. Current largest source files by physical lines are `lib/i18n.ts` (2,595), `lib/proforma.ts` (458), `components/store/header-navigation.tsx` (451), `lib/catalog-workbook.ts` (426), and `lib/catalog-test-database.ts` (388). The Phase 2 largest-function review remains applicable; no UI component was split.

### Dependencies, performance, and deployment packaging

The only lockfile dependency change remains `cross-spawn` `7.0.6` to `7.1.2`. The resolved archive is the official `registry.npmjs.org` tarball and its SHA-512 integrity matches registry metadata; the package is MIT-licensed and declares Node `>=8`. `npm explain cross-spawn` confirms the dependency chain through `cross-env`/`@react-three/drei` and ESLint. No other dependency update was found. Zero npm advisories do not establish comprehensive application security.

The Phase 3 synthetic 520-row snapshot benchmark remains the available performance evidence: three queries/1,045 records and 510 ms median before, versus one scoped query/520 records and 185 ms median after. It is not production evidence; memory usage was not measured, and it was not rerun in Phase 4.

Netlify packaging was exercised locally in WSL using a temporary Linux copy with all `.env*`, linked-site state, and credentials excluded. `netlify build --offline` selected `@netlify/build` 37.10.1 and Next.js Runtime v5.16.10, ran Prisma generation and Next.js 16.4.6 build, then bundled the server handler and middleware Edge Function. It used Node 22.23.5 and a synthetic local site ID; no provider API authentication or deployment occurred. The server handler contained 2,689 files and measured 119,813,584 uncompressed bytes (about 114.3 MiB), below Netlify's documented 250 MB uncompressed handler limit. A ZIP_DEFLATED compression measurement of the handler directory was 52,103,017 bytes (about 49.7 MiB); Netlify's current public function documentation specifies the uncompressed limit, not a separate compressed per-handler limit, so this is a measured ZIP-equivalent rather than a provider-upload artifact. The large 3D assets remain excluded from server tracing and are separate static assets.

The previous `.nvmrc` value of Node 20 conflicted with the current Netlify CLI and some locked packages requiring Node 22.13 or later. `.nvmrc` now requests Node 22, matching the successful Node 22.23.5 Linux packaging build and the supported Netlify runtime line. Netlify derives the default Functions runtime from the build Node version when it is a supported AWS Lambda runtime; any existing `AWS_LAMBDA_JS_RUNTIME` site override still requires owner verification. Local adapter packaging now passes, but this is not a provider-hosted deploy preview and does not verify site-specific environment settings, routing overrides, or remote upload acceptance.

## Final diff and release assessment

The current worktree contains 35 changed paths: 13 tracked modifications and 22 new files. Tracked changes are 550 insertions and 121 deletions; new files add 1,185 physical lines. The cross-spawn lockfile entry is the only dependency lock change. No catalog price, SKU, stock/unit, locale, or purchasing-eligibility records were changed. The existing 10 architecture diagrams were checked against the application shape; the environment-test wrapper is an operational test boundary and does not change commercial routes or runtime commerce behavior.

Remaining security/operational risks include the unresolved production incident metadata uncertainty; site-specific Netlify runtime settings not inspected; integration cases not rerun after adding the dual-URL guard; the stale local test configuration; process-local public submission rate limits; wildcard HTTPS image origins; no centralized CSP/response-header policy; and the conditional absence of storefront checkout/payment. These must not be obscured by a zero-advisory dependency audit.

Owner actions before release review:

1. Review retained production query/compute logs and migration-ledger state using the read-only procedure in the incident report; record any evidence gap and resolve it with the database owner.
2. Authorize a new disposable test database, configure both URLs in the ignored `.env.test`, and rerun the guarded preparation/integration cases without using the stale target.
3. Confirm in Netlify site settings that the build uses Node 22 and there is no incompatible `AWS_LAMBDA_JS_RUNTIME` override. A credential-free staging/preview build may verify site-specific settings if required; do not use production credentials or deploy production as part of this check.

Proposed commit sequence, if later authorized: (1) source-quality changes and catalog snapshot performance improvement; (2) security and test-environment isolation safeguards; (3) focused tests and CI configuration; (4) engineering, incident, database, deployment, and architecture documentation. The `cross-spawn` patch should remain with the security/dependency group. No commits were created.

**Release recommendation: NOT READY — LIST BLOCKERS.** The mandatory production incident owner review and guarded database suite rerun against an owner-authorized isolated target remain outstanding. Local Netlify packaging passed; the owner must still confirm the site's runtime override and staging settings.

### Remaining technical debt and release recommendation

1. The repository owner must review the production-target `migrate deploy` invocation and determine whether any migration-ledger metadata change occurred. No release approval until this is resolved.
2. Confirm whether storefront checkout is in scope. If so, order snapshots, stock/price revalidation, and provider confirmation remain unimplemented.
3. Keep `.env.test` on the stale target out of routine use; update local configuration to a freshly verified isolated database.
4. Require a Netlify deploy preview and verify its server-handler packaging, environment settings, and rollback path; local build is insufficient.
5. Continue review of mixed monetary types, the identity-specific price exception, distributed rate limiting, remote image hosts, and response headers.
6. No coverage percentage is available because coverage instrumentation is not configured. Admin image-loading performance was not measured.

**Release recommendation: NOT READY — LIST BLOCKERS.** The production-connection incident requires owner review, and Netlify deployment compatibility is not verified. Checkout scope also needs product-owner confirmation. No production deployment is authorized by this report.
