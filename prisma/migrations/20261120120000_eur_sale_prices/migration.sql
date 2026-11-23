ALTER TABLE "Product" ADD COLUMN "eurSalePrice" DECIMAL(12,2);
ALTER TABLE "ProductVariant" ADD COLUMN "eurSalePrice" DECIMAL(12,2);
ALTER TABLE "PriceHistory"
  ADD COLUMN "oldEurPrice" DECIMAL(12,2),
  ADD COLUMN "oldEffectiveEurPrice" DECIMAL(12,2),
  ADD COLUMN "newEurPrice" DECIMAL(12,2),
  ADD COLUMN "oldCurrency" "CurrencyCode",
  ADD COLUMN "newCurrency" "CurrencyCode",
  ADD COLUMN "variantId" TEXT,
  ADD COLUMN "importId" TEXT,
  ADD COLUMN "source" TEXT;

ALTER TABLE "Product" ADD CONSTRAINT "Product_eurSalePrice_positive" CHECK ("eurSalePrice" IS NULL OR "eurSalePrice" > 0);
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_eurSalePrice_positive" CHECK ("eurSalePrice" IS NULL OR "eurSalePrice" > 0);
