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
