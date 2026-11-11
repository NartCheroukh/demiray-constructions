# DeepL translation setup

The storefront keeps its existing local interface dictionaries and persistent `SiteTranslation` records. Selecting a language loads cached translations without a DeepL request on catalogue listing pages. An open product detail page may request translations for that product's displayed text, as described below.

## Environment

Set these server-side environment variables in `.env.local` for local development and in the Netlify site environment for deployed Functions:

```env
DEEPL_API_KEY=<DeepL API key>
DEEPL_API_URL=https://api-free.deepl.com/v2
```

Do not prefix the key with `NEXT_PUBLIC_` or expose it in client-side configuration. The application rejects non-DeepL API hosts. The key must be rotated if it has been posted in a chat, issue, or source file.

## Database migration

The migration `20261110210000_translation_system` only adds columns and tables. It preserves current `SiteTranslation` records as manual translations and initializes locale settings. The follow-up `20261110224300_disable_es_it_locales` only marks the legacy Spanish and Italian locale rows inactive; it does not delete their settings or translation records, and does not alter customer, product, or order data.

After reviewing the target database, apply the migration through the normal deployment process:

```powershell
npx prisma migrate deploy
npm run prisma:generate
```

Do not use `prisma migrate reset` or `prisma db push` against production.

## Translation behavior

The storefront locale list is Turkish, English, Arabic, Bosnian, Croatian, Serbian, Romanian, German, and French, in that order; database settings determine which are active. Spanish and Italian are supported by DeepL, but are not in the current storefront locale list and were explicitly disabled by the follow-up migration. Adding them requires a separate storefront and interface translation decision; this change does not reactivate them.

The application checks the account's live `GET /v3/languages?resource=translate_text` response, filters `usable_as_target`, and caches the result for ten minutes. English maps to `EN-US`; other storefront locales map to their uppercase language code. As verified against the live API, Arabic, Bosnian, Croatian, Serbian, Romanian, German, French, and English are supported targets. A language absent from the live target list uses saved manual translations or Turkish fallback, without reserving automatic translation budget. A failure to retrieve the list is reported rather than treated as evidence that the language is unsupported.

The admin translation page can search product and category text fields. Each selected field shows its source character count before translation. Results are stored by source text and locale with a SHA-256 source version; manual edits are marked separately and are never overwritten by automatic translation. A second request reuses the saved result unless an administrator explicitly chooses to translate it again.

The quota display reads the official `GET /v2/usage` response. Translation failures are stored without the API key or source text and include the provider trace ID when available.

The storefront loads only non-empty translations whose stored source hash still matches the source text. This current translation map is passed into the initial render and refreshed in memory when the visitor changes language. Missing translations for visible menu and submenu categories are requested on demand and saved through the same translation cache; only those navigation categories are considered, not the product catalog. These requests share the existing 10,000-character daily automatic-translation limit. Listing pages use saved product translations and Turkish fallback only; opening a product detail page, or changing the language while it is open, can translate that active product's name, displayed description, category, shipping note, and specification labels. Only database-derived text is sent; technical specification values, SKU, brand, prices, and stock are not submitted as fields. Missing, unsupported, invalid, or failed translations fall back to Turkish.

If a product's SKU is identical to its multiword, digit-free name, the SKU protection is not applied to that name field; the SKU itself remains unchanged. An older automatic translation that exactly matches the source is retried once on demand for this case and marked `DEEPL_PRODUCT_NAME`, including when the retry produces the same text. Manual translations are never replaced.

Automatic product-detail and navigation-category requests share a persistent, atomic daily limit of 10,000 characters, resetting at midnight UTC. The reservation counts the XML-escaped request text, including protection markup, and is not refunded on errors, so it may be more conservative than DeepL's billed character count. An automatic translation is attempted only once per reservation. The cap applies across visitors and locales, not to authenticated admin translations or other uses of the DeepL account. Once the limit is reached, cached translations still work and uncached text stays in Turkish. The daily counter uses `SiteSetting` rows and needs no additional migration. Manual translations are not overwritten. Automatic translation is public and the cap limits, but does not eliminate, quota consumption by automated visitors.

Images served from `/api/media/` are rendered without the Next.js optimizer so the browser requests the media route directly. On Netlify that route reads the `product-media` Blobs store. A plain local `next dev` process uses local `public/uploads` storage by default, so production Blob keys will return 404 locally unless the media is available in local storage or the app is run with the configured Netlify development environment.

## Local checks

```powershell
npx tsx --test lib/deepl.test.ts
npm run typecheck
npm run lint
npm run build
```
