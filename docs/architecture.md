# Architecture

## Current shape

The application is a Next.js App Router modular monolith. Route handlers, pages, and server actions form the application boundary; reusable storefront and admin UI lives in `components/`; domain workflows and infrastructure adapters live in `lib/`; Prisma owns relational persistence in PostgreSQL. This structure is intentionally retained rather than split into services or rewritten to mirror a diagram.

Server-rendered pages and server actions call domain functions and Prisma. Client components call same-origin route handlers for browser-driven operations such as uploads and on-demand translation. `lib/prisma.ts` provides the shared Prisma client; external services are accessed through focused adapters.

## System context

```mermaid
flowchart LR
  Visitor[Storefront visitor] --> App[Next.js application]
  Admin[Administrator] --> App
  App --> DB[(PostgreSQL / Neon)]
  App --> Blobs[Netlify Blobs]
  App --> DeepL[DeepL API, optional]
  App --> ResetMail[Configured password-reset mail endpoint]
  Admin -. "manual workflow only" .-> ExistingOrders[(Existing orders)]
  Visitor -. "cart only; no checkout" .-> App
  App -. "no payment integration" .-> Payment[Payment provider]
  App -. "real proforma delivery disabled" .-> ProformaMail[Proforma email provider]
```

The mail endpoint is used for password-reset delivery only when configured. Proforma email defaults to a mock/demo adapter and fails closed for live mode. No payment provider or storefront order-creation flow is implemented.

## Application architecture

```mermaid
flowchart TB
  Browser[Browser]
  subgraph Next[Next.js App Router]
    Pages[Pages and layouts]
    Actions[Server actions]
    Routes[Route handlers]
    UI[Storefront and admin components]
    Proxy[proxy.ts: admin/session and local demo gate]
  end
  subgraph Domain[lib domain workflows]
    Catalog[Catalog, SKU, workbook and pricing]
    Commerce[Cart, order snapshots and proforma]
    Identity[Authentication and access checks]
    Locale[Locale dictionaries and translations]
    Storage[Media and private-file storage adapter]
  end
  Prisma[Prisma client]
  DB[(PostgreSQL)]
  BlobStore[Netlify Blobs or local storage]
  DeepL[DeepL API]
  Browser --> Pages
  Browser --> Routes
  Browser --> Proxy
  Pages --> UI
  Pages --> Domain
  Actions --> Domain
  Routes --> Domain
  Catalog --> Prisma
  Commerce --> Prisma
  Identity --> Prisma
  Locale --> Prisma
  Locale --> DeepL
  Storage --> BlobStore
  Domain --> Prisma
  Prisma --> DB
```

The diagram describes the dominant direction, not an exhaustive import graph. Client components should use route handlers for privileged operations; server-side authorization remains in the application/domain boundary rather than relying only on navigation middleware.

## Module dependency sketch

```mermaid
flowchart LR
  StoreRoutes[Storefront pages and actions] --> StoreComponents[components/store]
  AdminRoutes[Admin pages and actions] --> AdminComponents[components/admin]
  AdminRoutes --> AdminAccess[lib/admin-access]
  StoreRoutes --> Contact[lib/contact-links and site-settings]
  AdminRoutes --> Catalog[lib/catalog-*]
  AdminRoutes --> Pricing[lib/eur-pricing and sale-currency]
  AdminRoutes --> Proforma[lib/proforma and proforma-pdf]
  PublicRoutes[Public API handlers] --> Validation[Zod schema validation]
  ReviewRoute[Project review route] --> BoundedBody[10 KB streaming body limit]
  PublicRoutes --> Project[lib/project-submission]
  PublicRoutes --> Translations[lib/translation-service]
  Catalog --> Prisma[lib/prisma]
  Pricing --> Prisma
  Proforma --> Prisma
  Project --> Storage[lib/storage]
  Project --> Prisma
  Translations --> Prisma
  Translations --> DeepL[lib/deepl]
```

Catalog, pricing, proforma, translation, and project-submission modules are existing logical boundaries. There is no separate application-service framework or dependency-injection container; add layers only where a concrete dependency or testability problem justifies them.

## Core database relationships

The diagram focuses on the main commerce, catalog, and operational relationships. Small lookup and join models are omitted; see `prisma/schema.prisma` for the complete schema.

```mermaid
erDiagram
  USER ||--o{ ADDRESS : owns
  USER o|--o{ ORDER : places
  USER ||--o{ CATALOG_IMPORT : uploads
  USER ||--o{ PRICE_HISTORY : changes
  USER o|--o{ AUDIT_LOG : performs
  BRAND o|--o{ PRODUCT : brands
  CATEGORY o|--o{ PRODUCT : classifies
  CATEGORY o|--o{ CATEGORY : parent_of
  PRODUCT ||--o{ PRODUCT_VARIANT : has
  PRODUCT ||--o{ PRODUCT_IMAGE : displays
  MEDIA_ASSET o|--o{ PRODUCT_IMAGE : backs
  PRODUCT ||--o{ PRODUCT_ATTRIBUTE : describes
  PRODUCT ||--o{ INVENTORY_MOVEMENT : tracks
  PRODUCT ||--o{ PRICE_HISTORY : records
  CATALOG_IMPORT ||--o{ CATALOG_IMPORT_ROW : stages
  PRODUCT o|--o{ CATALOG_IMPORT_ROW : matched_product
  PRODUCT_VARIANT o|--o{ CATALOG_IMPORT_ROW : matched_variant
  CART ||--o{ CART_ITEM : contains
  PRODUCT ||--o{ CART_ITEM : selected
  PRODUCT_VARIANT o|--o{ CART_ITEM : selected_variant
  ORDER ||--o{ ORDER_ITEM : snapshots
  ORDER ||--o{ ORDER_STATUS_HISTORY : records
  ORDER o|--o| PAYMENT : has
  ORDER o|--o| SHIPMENT : has
  ORDER o|--o| PROFORMA : documents
  PROFORMA ||--o{ PROFORMA_EMAIL_LOG : logs
  PRODUCT o|--o{ PROJECT_REVIEW : reviewed
  PROJECT_INQUIRY ||--o{ PROJECT_INQUIRY_ATTACHMENT : includes
  SITE_SETTING {
    string key UK
    string value
  }
  SITE_TRANSLATION {
    string source
    string locale
    string value
  }
  SITE_LOCALE {
    string code PK
    boolean isActive
  }
```

`Proforma.orderId` is unique and nullable, so an order has at most one linked proforma. Proforma documents store a validated JSON snapshot and generated PDF bytes. Product and order data have nullable snapshot fields to preserve older records without inferring historical values from current catalog data.

## Authentication and authorization

```mermaid
sequenceDiagram
  actor Admin
  participant Browser
  participant NextAuth
  participant DB as PostgreSQL
  participant Proxy as proxy.ts
  participant Guard as requireAdmin
  Admin->>Browser: Submit credentials
  Browser->>NextAuth: Credentials sign-in
  NextAuth->>DB: Find active user by name/email
  NextAuth->>NextAuth: Compare password hash
  NextAuth-->>Browser: JWT session with user ID and role
  Browser->>Proxy: Request /admin/*
  Proxy->>Proxy: Verify JWT and allowed role
  Proxy-->>Browser: Continue or redirect
  Browser->>Guard: Invoke protected page/action/API
  Guard->>DB: Reload role and isActive by user ID
  Guard-->>Browser: Continue or reject
```

The proxy is an early navigation gate. Protected server actions and API handlers also use `requireAdmin`, which rechecks the account in PostgreSQL. Keep authorization at the protected operation even if the request has already passed through the proxy.

## Catalog pricing and cart eligibility

```mermaid
flowchart TD
  Workbook[Workbook or manual admin price] --> Review[Validate identity, unit, source and approval]
  Review --> Apply[Confirmed EUR price on product or variant]
  Apply --> Price[ getEurSalePrice ]
  Estimate[Estimated EUR price] -. display only .-> Storefront[Storefront display]
  Price -->|fixed, active, eligible unit and stock| Cart[Cart action revalidates price and quantity]
  Price -->|missing or unverified| Quote[Quote-only or not purchasable]
  Cart --> CartRows[(Cart items with unit snapshot)]
  Catalog[Catalog changes] --> History[Price history and audit]
  Apply --> History
  Special[Explicitly confirmed legacy item exception] --> Price
```

Confirmed EUR prices use `Decimal`; estimates are separate display-only values and are never accepted as sale prices. Legacy EUR fields remain supported. The identity-specific confirmed-price exception in `lib/sale-currency.ts` is preserved pending an approved data migration; do not remove or alter its price without verifying the underlying commercial record. There is no checkout edge from the cart to order creation today.

## Excel catalog import

```mermaid
flowchart LR
  Upload[Admin upload: XLS, XLSX, XLSM or CSV] --> Size[4 MiB request and workbook limits]
  Size --> Parse[Parse sheets, headers, formulas and units]
  Parse --> Map{Mapping required?}
  Map -->|yes| AdminMap[Admin maps or skips unknown sheets]
  AdminMap --> Validate
  Map -->|no| Validate[Validate rows, currency, SKU and source values]
  Validate --> Match[Match catalog products and variants]
  Match --> Stage[Persist idempotent import draft]
  Stage --> Preview[Review proposed fields and conflicts]
  Preview --> Confirm{Explicit admin confirmation}
  Confirm -->|no| Stop[No catalog changes]
  Confirm -->|yes| Apply[Bounded serializable apply steps]
  Apply --> Audit[Audit log and price history]
  Apply --> Report[Downloadable run report]
  Audit --> Rollback[Previewed guarded rollback]
```

The preview stage does not itself apply product changes. Applying a staged plan is explicit; rows are revalidated and related SKU/price changes use transactions. Detailed format and validation rules remain in the catalog sections of `README.md`.

## Cart and order lifecycle

```mermaid
flowchart TD
  Visitor[Visitor or customer] --> Add[Add or update cart]
  Add --> Recheck[Recheck fixed EUR price, activity, stock and unit]
  Recheck --> Cart[(Cart and CartItem)]
  Cart --> NoCheckout[No storefront checkout or payment integration]
  ExistingOrder[(Existing or separately created Order)] --> Admin[Admin status and audit workflow]
  Admin --> Snapshot[Order and item snapshots]
  Admin -->|eligible status| Proforma[Create one order-linked proforma]
  Snapshot --> Proforma
  Proforma --> Immutable[Snapshot JSON and stored PDF bytes]
  Immutable --> Resend[Manual resend reuses saved PDF snapshot]
  Resend --> Demo[Mock result only; live provider fails closed]
```

Do not treat cart state as an order or invent a successful payment signal. Any future checkout requires server-side price and inventory validation and a transactional order snapshot before a payment-success transition can trigger order documentation.

## Multilingual translation

```mermaid
sequenceDiagram
  actor Visitor
  participant UI as Locale provider
  participant API as Translation API
  participant Service as translation-service
  participant DB as PostgreSQL
  participant DeepL
  Visitor->>UI: Select active locale
  UI->>API: Request saved locale map
  API->>DB: Read active locale and current translations
  DB-->>UI: Saved translations
  UI->>API: Optional product/category translation request
  API->>Service: Source text, locale and protected terms
  Service->>DB: Check manual/cache entry and claim source lock
  Service->>DB: Reserve shared daily budget when applicable
  Service->>DeepL: Translate supported target
  DeepL-->>Service: Translated text
  Service->>DB: Persist versioned automatic translation
  Service-->>UI: Result or Turkish fallback
```

Manual translations are not overwritten by automatic requests. Automatic storefront product and navigation-category translation shares an atomic daily budget and is quota-limited; admin translation behavior is separate. See `docs/deepl-translation.md` for exact current locale and quota behavior.

## Deployment and validation

```mermaid
flowchart LR
  Dev[Developer or pull request] --> CI[GitHub Actions validation only]
  CI --> Checks[Install, Prisma validate, lint, typecheck, unit tests, client generation, build]
  Source[Repository revision] --> Netlify[Netlify Next.js plugin]
  Netlify --> Functions[Next.js server handlers]
  Functions --> Neon[(PostgreSQL)]
  Functions --> Blobs[Netlify Blobs]
  Functions --> DeepL[DeepL API when configured]
  CI -. no deploy credentials or deploy step .-> Netlify
```

`netlify.toml` configures Prisma Client generation and `next build`; migrations are not part of that build command. Netlify site settings, production secrets, database identity, and release approval are external to this repository and must be verified for each deployment.
