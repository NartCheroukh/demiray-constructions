ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "stockUnit" TEXT;
ALTER TABLE "CartItem" ADD COLUMN IF NOT EXISTS "unitSnapshot" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "unitSnapshot" TEXT;

UPDATE "Product"
SET "stockUnit" = '__unverified__'
WHERE "stockUnit" IS NULL
  AND lower(trim("unit")) <> 'adet';

ALTER TABLE "Address"
ALTER COLUMN "country" SET DEFAULT 'Türkiye';
