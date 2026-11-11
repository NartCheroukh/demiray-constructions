CREATE TYPE "ProformaKind" AS ENUM ('DEMO', 'ORDER');
CREATE TYPE "ProformaEmailStatus" AS ENUM ('PREVIEW', 'SIMULATED', 'DISABLED', 'FAILED', 'SENT');

CREATE TABLE "Proforma" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "kind" "ProformaKind" NOT NULL,
    "orderId" TEXT,
    "createdById" TEXT,
    "currencyCode" "CurrencyCode" NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL,
    "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxAmount" DOUBLE PRECISION NOT NULL,
    "shippingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "pdfBytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Proforma_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProformaEmailLog" (
    "id" TEXT NOT NULL,
    "proformaId" TEXT NOT NULL,
    "status" "ProformaEmailStatus" NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProformaEmailLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Proforma_number_key" ON "Proforma"("number");
CREATE UNIQUE INDEX "Proforma_orderId_key" ON "Proforma"("orderId");
CREATE INDEX "Proforma_kind_createdAt_idx" ON "Proforma"("kind", "createdAt");
CREATE INDEX "Proforma_createdAt_idx" ON "Proforma"("createdAt");
CREATE INDEX "Proforma_createdById_idx" ON "Proforma"("createdById");
CREATE INDEX "ProformaEmailLog_proformaId_createdAt_idx" ON "ProformaEmailLog"("proformaId", "createdAt");

ALTER TABLE "Proforma" ADD CONSTRAINT "Proforma_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProformaEmailLog" ADD CONSTRAINT "ProformaEmailLog_proformaId_fkey"
FOREIGN KEY ("proformaId") REFERENCES "Proforma"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "customerSnapshotJson" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "variantSnapshot" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "vatRateSnapshot" DOUBLE PRECISION;
