# Proforma invoice document design

The attached `proforma_invoice_example_black_gold.pdf` is the visual reference. Keep its A4 portrait layout and black, warm-gold, and white palette; do not copy any sample identities, addresses, contact details, products, prices, or invoice number into application data.

## Required document structure

1. A full-width charcoal header with the Demiray monogram and configurable company name on the left; `PROFORMA INVOICE`, an explicit non-tax-invoice notice, and a small proforma badge on the right.
2. A thin gold divider below the header.
3. A rounded document metadata row for the unique proforma number, issue date, currency, and 15-day validity.
4. Side-by-side seller and buyer cards. Buyer billing and delivery addresses must remain visibly distinct.
5. A slim delivery/payment/lead-time summary row.
6. An `ITEM DETAILS` title bar and gold table header. Include line number, description, SKU/variant when present, quantity, unit, unit price, VAT, and line amount.
7. A right-aligned totals block for subtotal, discount, VAT, shipping, and grand total, followed by the configurable footer note and the non-tax-invoice notice.

Use the immutable snapshot stored with each proforma for every PDF render. Never look up current customer, order-item, product-price, or company-setting values when rendering an existing proforma. Order VAT allocations must use recorded order totals; do not infer a historical product tax rate from the current product record. When creating an order, save the customer/contact details in `Order.customerSnapshotJson`, and save each order line's variant and VAT in `OrderItem.variantSnapshot` and `OrderItem.vatRateSnapshot`. These new fields are nullable for older records; only fall back to the customer profile when a legacy snapshot is absent.

The Demiray monogram in `public/demiray-logo.svg` is the same inline vector mark used by the storefront header. Company data, logo path, and footer note are editable in the Proforma settings screen. Demo documents must only be created from the demo form and must not reference or mutate real orders or customers.

Email dispatch defaults to `PROFORMA_EMAIL_MODE=DEMO`. The demo adapter only records a simulated result and never makes a network request. A non-demo mode fails closed until an actual provider adapter and its secret configuration are deliberately added.

## Local offline demo

Use `/dev/proforma-demo` only from a loopback host while `NODE_ENV=development`. This isolated preview does not use admin sessions, Prisma, Neon, migrations, production orders, or localStorage. Form data lives only in browser memory and is cleared on refresh; PDF generation uses the same A4 template and a local-only mock email adapter. Keep the route unavailable outside local development and do not add sample customer or product records to application data.

The local demo supports both a manual proforma and a simulated completed order. The automatic path requires an explicit demo payment confirmation, snapshots the billing/delivery and item values, and uses an in-memory idempotency key so a retry for the same demo order reuses its proforma and does not repeat the automatic email simulation. Manual resend uses the saved document identity and snapshot. Every mock email result must be labeled `DEMO · GÖNDERİLMEDİ`; a simulated result is never a sent email.

There is currently no storefront checkout or order-creation route in this project. The existing paid/approved order status transition can create one order-linked proforma using the persisted order snapshots; automatic real email delivery remains disabled. Do not invent a payment success signal or connect order creation to the billing form alone. When checkout is implemented, validate catalog prices and inventory server-side, persist the customer/order snapshots and payment outcome in the same order workflow, then invoke the order proforma adapter only after successful order completion. Keep the unique order-to-proforma relation and persist an email idempotency/delivery result before enabling a live provider.

Order items currently have no sale-unit snapshot, and order proformas use the legacy `adet` unit. Until a sale-unit snapshot is implemented, the storefront must not add non-`adet` products to the cart for ordering. To enable them safely, first back up the database and deploy a nullable order-item unit snapshot with an additive migration; do not backfill historical units from current product records. The future checkout must validate and snapshot the unit alongside price and quantity in the order transaction. Order details and new order proformas must then use that snapshot, while existing orders and already stored proforma PDFs remain unchanged; test the migration and rollback on an isolated database before deploying.
