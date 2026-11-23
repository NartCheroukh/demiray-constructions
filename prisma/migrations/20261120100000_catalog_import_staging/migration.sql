CREATE TABLE "CatalogImport" (
  "id" TEXT NOT NULL,
  "fileHash" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CatalogImport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CatalogImportRow" (
  "id" TEXT NOT NULL,
  "importId" TEXT NOT NULL,
  "rowNumber" INTEGER NOT NULL,
  "sku" TEXT NOT NULL,
  "normalizedSku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "categoryLabel" TEXT NOT NULL,
  "generalName" TEXT NOT NULL,
  "categoryId" TEXT,
  "eurPrice" DECIMAL(12,2),
  "source" JSONB NOT NULL,
  "issues" JSONB NOT NULL,
  "suggestions" JSONB NOT NULL,
  "matchProductId" TEXT,
  "matchVariantId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CatalogImportRow_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CatalogImport_fileHash_key" ON "CatalogImport"("fileHash");
CREATE INDEX "CatalogImport_createdAt_idx" ON "CatalogImport"("createdAt");
CREATE UNIQUE INDEX "CatalogImportRow_importId_rowNumber_key" ON "CatalogImportRow"("importId", "rowNumber");
CREATE INDEX "CatalogImportRow_importId_status_rowNumber_idx" ON "CatalogImportRow"("importId", "status", "rowNumber");
CREATE INDEX "CatalogImportRow_normalizedSku_idx" ON "CatalogImportRow"("normalizedSku");
CREATE INDEX "CatalogImportRow_matchProductId_idx" ON "CatalogImportRow"("matchProductId");

ALTER TABLE "CatalogImport" ADD CONSTRAINT "CatalogImport_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CatalogImportRow" ADD CONSTRAINT "CatalogImportRow_importId_fkey" FOREIGN KEY ("importId") REFERENCES "CatalogImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CatalogImportRow" ADD CONSTRAINT "CatalogImportRow_matchProductId_fkey" FOREIGN KEY ("matchProductId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CatalogImportRow" ADD CONSTRAINT "CatalogImportRow_matchVariantId_fkey" FOREIGN KEY ("matchVariantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CatalogImportRow" ADD CONSTRAINT "CatalogImportRow_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;
