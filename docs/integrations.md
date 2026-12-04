# Integrations

## PostgreSQL and Prisma

The application connects through Prisma using `DATABASE_URL`; `DIRECT_URL` is used by Prisma operations that require a direct connection. Production currently uses Neon PostgreSQL. Test connections are separately guarded and must target an isolated `_test` database.

## Netlify Blobs

When `NETLIFY=true`, `lib/storage.ts` uses the `product-media` store for public WebP media and `project-private-files` for private inquiry attachments. Local development defaults to `public/uploads` for public images and `private/project-files` for private files. Private files are served through an admin-authorized API route.

## DeepL

DeepL is optional and configured with server-side `DEEPL_API_KEY` and an official `/v2` endpoint. Storefront product/category translation is on demand, persisted, and bounded by a shared daily character budget. It is not required for Turkish content or saved/manual translations. See `deepl-translation.md` for locale and quota behavior.

## Email

Password-reset delivery uses a configured `EMAIL_DELIVERY_URL` endpoint and optional bearer token. `.env.example` provides blank placeholders only; configure a trusted provider deliberately and protect its credentials.

Proforma email is separate. The default adapter simulates only; selecting live mode currently fails closed because no real proforma provider is implemented. Do not describe a simulated email as sent.

## Payments and other external services

There is no payment provider or storefront checkout integration in the current repository. WhatsApp contact links and Google Maps directions are links opened by the visitor, not server-side integrations.
