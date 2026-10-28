ALTER TABLE "ProjectReview"
  ALTER COLUMN "categorySlug" DROP NOT NULL,
  ADD COLUMN "productId" TEXT;

ALTER TABLE "ProjectReview"
  ADD CONSTRAINT "ProjectReview_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProjectReview_target_check"
  CHECK (("categorySlug" IS NOT NULL AND "productId" IS NULL) OR ("categorySlug" IS NULL AND "productId" IS NOT NULL));

CREATE INDEX "ProjectReview_productId_status_createdAt_idx"
  ON "ProjectReview"("productId", "status", "createdAt");
