# Business rules

This document records invariants that must remain explicit in application code and tests.

## Catalog identity and pricing

- Product and variant SKUs identify commercial records. Existing SKUs are not silently rewritten.
- Only fixed, verified EUR prices are eligible for storefront sale. Estimated EUR values are display-only; they cannot be used in a cart or order.
- A variant must have its own confirmed price when it cannot safely inherit one. Do not infer price from a sibling variant.
- Legacy TRY prices and their currency are not converted by EUR pricing workflows.
- The product's sale unit and the verified stock unit must be compatible before cart quantity changes are accepted. Do not infer or convert historical stock units.
- Workbook imports require explicit review and confirmation. Invalid or missing price data cannot clear a confirmed price; SKU and price actions remain independently reviewable where supported.
- Product `İD-030` displays its stored EUR base product price separately from its unpriced cable options. It remains quote-only until option pricing and stock are confirmed. Its NYA/NYM choices are code-defined quote options, not database variants; the server validates the selected option and snapshots its code, description and metre/top unit in the quote. Stored catalog price, stock and unit remain unchanged, and existing cart entries cannot be ordered or quoted as if they were configured cable options.

## Storefront brand display

- Ceramic adhesive, adhesive trowels, ceramic mallets, the identified ceramic spacers, cutter and wedges, parquet underlay and parquet cutting saws do not display brand names or logos, even if an incorrect brand relation exists. The rule uses canonical product names and verified product identities, not translated display text.
- The customer-approved welding machines, welding wire, electrode, electrode holder, torches, flooring and bathroom brand labels are presentation metadata matched by both product ID and SKU. They take precedence over a single assigned brand on those products, without changing database brand records or relations. Other engineered flooring remains excluded unless explicitly identified.
- Other product cards prefer an assigned active brand over supplementary labels. Brand names and logos are excluded from translation. Products without displayable brands have no empty brand element; the detail page does not substitute the storefront name for a missing brand.
- Every shared product card places eligible brands immediately below its name, in a left-aligned vertical list. Names wrap without truncation; the flexible summary and reserved pricing/note area keep grid cards and their price, stock, and action positions aligned without changing brand assignments.
- A `Lamine` category is not interchangeable with a `Lamine parke` product. The customer-approved Şerifoğlu label applies to the identified Lamine parke product, not an inferred category or a new database brand.
- Brand visibility changes never mutate catalog prices, stock, SKUs, variants, or order snapshots. Existing supplementary ceramic/electric-tool labels are presentation metadata, not persisted brand assignments.

## Cart, orders, and snapshots

- Cart actions revalidate active status, fixed-price eligibility, stock, variant, and unit at the server boundary.
- Cart state is not an order. There is currently no storefront checkout or payment-provider callback.
- Existing order records preserve customer, item, variant, unit, and VAT snapshots where available. Older nullable snapshots must not be backfilled from current product records.
- Administrative order-status changes are audited and may create the unique linked proforma when the order reaches an eligible status.

## Proforma documents

- Render existing proformas from their immutable snapshot and stored PDF. Manual resend reuses the saved document rather than current company/customer/product data.
- A proforma is not an official tax invoice.
- The local demo remains loopback-only, development-only, in-memory, and mock-email-only. A simulated email is labeled `DEMO · GÖNDERİLMEDİ`.
- Live proforma email remains disabled until a deliberately configured provider is implemented and explicitly enabled.

The proforma layout and safety requirements are maintained in `proforma-invoice-reference.md`. Catalog workbook details are in the relevant sections of `../README.md`.
