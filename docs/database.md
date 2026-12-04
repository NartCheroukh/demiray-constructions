# Database and data safety

## Persistence

The application uses Prisma and PostgreSQL. `lib/prisma.ts` shares a client in non-production development to avoid extra connections during hot reload. The schema and ordered migrations live in `prisma/schema.prisma` and `prisma/migrations/`.

Core data groups include:

- Identity and access: users, credentials, sessions, addresses, reset tokens, audit records.
- Catalog: categories, brands, products, variants, attributes, product images, and media assets.
- Commerce: carts and cart items; existing orders, order items, payments, shipments, status history, and proformas.
- Catalog operations: staged imports and rows, price batches, price history, and inventory movements.
- Site configuration: key/value settings, locales, translations, translation locks, and translation errors.
- Project services: inquiries, private attachments, and product/category reviews.

See the core relationship diagram in `architecture.md` and the complete constraints in `../prisma/schema.prisma`.

## Data integrity rules

- Confirm database identity before any write, migration, seed, or integration-test command.
- Use only a newly created local or isolated test database for development and tests. The guarded catalog test helper verifies `_test` naming, Neon branch identity where applicable, complete migration history, and empty application tables before writing; `_prisma_migrations` is validated separately.
- Provision a fresh catalog test database from the checked-in Prisma migration history with `npm run test:catalog:prepare`. Configure separate pooled and direct test URLs in ignored `.env.test`; the wrapper verifies both endpoint identities and the empty schema before starting any Prisma migration child. The historical safety-category migration has reviewed data preconditions, so preparation stages its exact temporary prerequisites, applies the unmodified repository migrations, and removes only verified fixture rows. Do not use `prisma db push` to conceal migration drift. See the production migration-check [incident report](./incident-report-2026-12-03-production-migration-check.md) for the owner review requirement.
- Production migrations require a separately reviewed release, verified target, restorable backup, and explicit approval. The production process and current migration notes are documented in `README.md`.
- Do not use `prisma migrate reset` or `prisma db push` against a database containing data.
- Historical customer, order-item, unit, VAT, price, and proforma values must come from persisted snapshots when present. Do not reconstruct a historical document from current catalog or company settings.
- SKU and stock identity are business data; do not rewrite them as part of general cleanup.

## Monetary representation

Confirmed EUR catalog prices and import prices use Prisma `Decimal`. Several legacy product and commerce fields—including order totals and order-line amounts—remain `Float`. This mixed representation is documented technical debt, not permission to change prices or perform an unreviewed migration. See `technical-debt.md`.

## Transactions

Catalog application and rollback workflows use bounded transactional steps; related SKU and price fields are applied together where required. Order-status history and audit records are written with the status change. Changes to transaction boundaries require focused failure and concurrency tests against an isolated test database.
