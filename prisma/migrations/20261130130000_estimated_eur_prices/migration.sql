ALTER TABLE "Product"
ADD COLUMN "eurPriceEstimate" DECIMAL(12, 2),
ADD COLUMN "eurPriceEstimateMetadata" JSONB;

ALTER TABLE "ProductVariant"
ADD COLUMN "eurPriceEstimate" DECIMAL(12, 2),
ADD COLUMN "eurPriceEstimateMetadata" JSONB;
