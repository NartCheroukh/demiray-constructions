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
5. Run `npx prisma db push`
6. Run `npm run db:seed`
7. Start dev server: `npm run dev`

## Project notes

This is a foundation for a real e-commerce deployment, with storefront, catalog, auth, admin routes, quotes, carts, and analytics structure ready for extension.
