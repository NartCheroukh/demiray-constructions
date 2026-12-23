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
Netlify runs `npx prisma generate && npm run build`, generating Prisma Client once from the checked-out schema before `next build`, even when dependencies were restored from cache. No migration runs as part of the build. If the Netlify site overrides the build command, it must preserve this generation step.

## Translation behavior

The storefront locale list is Turkish, English, Arabic, Bosnian, Croatian, Serbian, Romanian, German, and French, in that order; database settings determine which are active. Spanish and Italian are supported by DeepL, but are not in the current storefront locale list and were explicitly disabled by the follow-up migration. Adding them requires a separate storefront and interface translation decision; this change does not reactivate them.

The application checks the account's live `GET /v3/languages?resource=translate_text` response, filters `usable_as_target`, and caches the result for ten minutes. English maps to `EN-US`; other storefront locales map to their uppercase language code. As verified against the live API, Arabic, Bosnian, Croatian, Serbian, Romanian, German, French, and English are supported targets. A language absent from the live target list uses saved manual translations or Turkish fallback, without reserving automatic translation budget. A failure to retrieve the list is reported rather than treated as evidence that the language is unsupported.

The admin translation page can search product, active variant, category, and saved project-page text fields. Project content is translated only when an administrator saves or explicitly requests a translation; browsing project pages does not consume DeepL quota. Each selected field shows its source character count before translation. Results are stored by source text and locale with a SHA-256 source version; manual edits are marked separately and are never overwritten by automatic translation. A second request reuses the saved result unless an administrator explicitly chooses to translate it again.

The quota display reads the official `GET /v2/usage` response. Translation failures are stored without the API key or source text and include the provider trace ID when available.

The storefront loads only non-empty translations whose stored source hash still matches the source text. The locale map served to the browser (initial render and `/api/translations`) is the builtin interface dictionary merged with these stored records, so storefront pages no longer bundle the per-locale dictionaries in client JavaScript; client code imports `lib/i18n-core`, while the dictionary tables remain server-side in `lib/i18n.ts`. Missing translations for visible menu and submenu categories are requested on demand and saved through the same translation cache; only those navigation categories are considered, not the product catalog. These requests share the existing 10,000-character daily automatic-translation limit. Listing pages use saved product translations and Turkish fallback only; opening a product detail page, or changing the language while it is open, can translate that active product's name, displayed description, category, shipping note, and specification labels; sources already saved for that locale are resolved in one batched read before any DeepL request. Only database-derived text is sent; technical specification values, SKU, brand, prices, and stock are not submitted as fields. Missing, unsupported, invalid, or failed translations fall back to Turkish.

The browser retains separate translation maps for languages visited in the current page session and immediately displays those maps on a return visit. A background refresh incorporates manual edits and persisted translations; only the latest language selection can update the screen. `/api/translations` responses carry a content-derived `ETag` with `Cache-Control: private, no-cache`, so an unchanged map revalidates as a body-less 304 while edits still invalidate immediately. The server coalesces concurrent locale-map reads and caches validated records for thirty seconds per process, invalidating the local cache after edits and automatic writes. Other server instances may therefore show an older value for up to thirty seconds; the browser refreshes on each selection. Neon remains the source of truth.

Automatic category and product fields are processed with bounded concurrency. Requests for the same target arriving in the same process within 40 ms are batched (at most 20 texts and 80 KB of encoded text per batch). Each source retains its own database lock, quota reservation, protected terms, persistence and manual-override protection. Different server instances may send separate batches, but the per-source database lock prevents duplicate translation of the same source and locale. Failed or ambiguous automatic requests are not retried, to avoid charging the same text twice; admin requests use bounded retry. DeepL receives shared construction-domain context, which does not itself count as translated text.

DeepL glossary support is checked against the live text-translation language features. To opt in, create and review a glossary in the DeepL account with a Turkish-to-target dictionary, then set the server-side `DEEPL_GLOSSARY_ID_EN`, `DEEPL_GLOSSARY_ID_DE`, etc. for the desired target language. No glossary is created or activated automatically; a configured unsupported pair or invalid glossary produces a logged translation error and Turkish fallback. As checked against the live API, Turkish and EN/AR/DE/FR/RO support the glossary feature; BS/HR/SR did not. The glossary applies to newly generated translations, not existing cached records. Admin manual edits remain the authoritative way to correct terminology.

Product-detail translation also includes the variant type and active variant names containing letters but no digits, except names identical to a product or variant SKU. Built-in variant labels do not consume DeepL quota; saved manual translations remain authoritative. Numeric measurements and SKU-like names are not sent automatically, though saved translations can still be displayed.

If a product's SKU is identical to its multiword, digit-free name, the SKU protection is not applied to that name field; the SKU itself remains unchanged. An older automatic translation that exactly matches the source is retried once on demand for this case and marked `DEEPL_PRODUCT_NAME`, including when the retry produces the same text. Manual translations are never replaced.

Automatic product-detail and navigation-category requests share a persistent, atomic daily limit of 10,000 characters, resetting at midnight UTC. The reservation counts the XML-escaped request text, including protection markup, and is not refunded on errors, so it may be more conservative than DeepL's billed character count. An automatic translation is attempted only once per reservation. The cap applies across visitors and locales, not to authenticated admin translations or other uses of the DeepL account. Once the limit is reached, cached translations still work and uncached text stays in Turkish. The daily counter uses `SiteSetting` rows and needs no additional migration. Manual translations are not overwritten. Automatic translation is public and the cap limits, but does not eliminate, quota consumption by automated visitors.

Images served from `/api/media/` are rendered without the Next.js optimizer so the browser requests the media route directly. On Netlify that route reads the `product-media` Blobs store. A plain local `next dev` process uses local `public/uploads` storage by default, so production Blob keys will return 404 locally unless the media is available in local storage or the app is run with the configured Netlify development environment.

## Local checks

```powershell
npx tsx --test lib/deepl.test.ts
npx tsx --test lib/category-translation.test.mjs lib/product-translation.test.mjs lib/site-translations.test.ts
npm run typecheck
npm run lint
npm run build
```

## Storefront search and proactive translation

The storefront prefetches enabled language dictionaries in pairs after initial rendering.
A first-time selection waits for the saved dictionary before switching, while preloaded
languages apply immediately and refresh after 60 seconds. The translation response
includes Server-Timing to measure server work. No product or navigation component
submits on-demand DeepL translation requests anymore.

The scheduled Netlify function `translation-warmup` runs every 15 minutes in
production. It rotates across enabled languages, discovers active product names,
categories, variant labels, visible specification values, descriptions and the
audited static interface labels, then fills missing translations using the existing
DeepL service (including manual-edit protections and the shared 10,000-character
daily cap). It checks account quota before processing and logs coverage and
completion counts. Missing records can take days to fill under that cap.
Existing public translation endpoints remain compatible with older clients.
No automatic write touches product, price, stock or order tables.

Search ranks normalized Unicode tokens, typo/transposition matches, translated
catalog labels and construction synonyms in a compact, minute-cached read-only
catalog index. Catalog filters still run against current database fields. Header
suggestions debounce requests and cancel outdated searches.
