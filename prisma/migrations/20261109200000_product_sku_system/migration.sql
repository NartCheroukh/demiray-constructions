ALTER TABLE "Category"
ADD COLUMN "skuPrefix" TEXT,
ADD COLUMN "skuCounter" INTEGER NOT NULL DEFAULT 0;

CREATE TYPE "CurrencyCode" AS ENUM ('TRY', 'EUR', 'USD', 'GBP');
ALTER TABLE "Product"
ADD COLUMN "currencyCode" "CurrencyCode" NOT NULL DEFAULT 'TRY',
ADD COLUMN "customsShippingNote" TEXT;
ALTER TABLE "Order" ADD COLUMN "currencyCode" "CurrencyCode" NOT NULL DEFAULT 'TRY';
ALTER TABLE "OrderItem"
ADD COLUMN "sku" TEXT,
ADD COLUMN "currencyCode" "CurrencyCode" NOT NULL DEFAULT 'TRY';

WITH normalized_categories AS (
  SELECT
    category."id",
    regexp_replace(
      lower(translate(category."name", 'çğıöşüÇĞİÖŞÜ', 'cgiosuCGIOSU')),
      '[^a-z0-9]+',
      ' ',
      'g'
    ) AS normalized_name
  FROM "Category" AS category
), candidates AS (
  SELECT
    category."id",
    CASE
      WHEN category.normalized_name LIKE 'banyo wc%' THEN 'BW'
      WHEN category.normalized_name = 'el aletleri' THEN 'EA'
      WHEN category.normalized_name = 'elektrik aksesuarlari' THEN 'EKA'
      WHEN category.normalized_name = 'elektrikli aletler' THEN 'ELA'
      WHEN category.normalized_name = 'kaba insaat malzemesi' THEN 'KIMX'
      WHEN category.normalized_name = 'kaba insaat malzemeleri' THEN 'KIM'
      WHEN category.normalized_name = 'calisan guvenligi' THEN 'CG'
      WHEN category.normalized_name = 'cevre guvenligi' THEN 'CEG'
      ELSE upper(left(array_to_string(ARRAY(
        SELECT left(word, 1)
        FROM regexp_split_to_table(
          category.normalized_name,
          '[^a-z0-9]+'
        ) AS words(word)
        WHERE word <> ''
      ), ''), 8))
    END AS prefix
  FROM normalized_categories AS category
), unambiguous AS (
  SELECT prefix
  FROM candidates
  WHERE prefix <> ''
  GROUP BY prefix
  HAVING count(*) = 1
)
UPDATE "Category" AS category
SET "skuPrefix" = candidates.prefix
FROM candidates
JOIN unambiguous USING (prefix)
WHERE category."id" = candidates."id";

CREATE UNIQUE INDEX "Category_skuPrefix_key" ON "Category"("skuPrefix");
CREATE INDEX "ProductVariant_sku_idx" ON "ProductVariant"("sku");
ALTER TABLE "ProductVariant" ADD COLUMN "imageUrl" TEXT;

CREATE OR REPLACE FUNCTION enforce_global_sku_uniqueness()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."sku" IS NULL OR btrim(NEW."sku") = '' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."sku" IS NOT DISTINCT FROM OLD."sku" THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(upper(NEW."sku"), 0));

  IF TG_TABLE_NAME = 'Product' THEN
    IF EXISTS (SELECT 1 FROM "Product" WHERE upper("sku") = upper(NEW."sku") AND "id" <> NEW."id")
      OR EXISTS (SELECT 1 FROM "ProductVariant" WHERE upper("sku") = upper(NEW."sku")) THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'SKU_ALREADY_EXISTS';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM "Product" WHERE upper("sku") = upper(NEW."sku"))
      OR EXISTS (SELECT 1 FROM "ProductVariant" WHERE upper("sku") = upper(NEW."sku") AND "id" <> NEW."id") THEN
      RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'SKU_ALREADY_EXISTS';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Product_global_sku_unique"
BEFORE INSERT OR UPDATE OF "sku" ON "Product"
FOR EACH ROW EXECUTE FUNCTION enforce_global_sku_uniqueness();

CREATE TRIGGER "ProductVariant_global_sku_unique"
BEFORE INSERT OR UPDATE OF "sku" ON "ProductVariant"
FOR EACH ROW EXECUTE FUNCTION enforce_global_sku_uniqueness();
