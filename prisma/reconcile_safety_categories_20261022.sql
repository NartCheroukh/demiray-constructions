-- Reviewed, one-time reconciliation for the existing Demiray Tedarikim records.
-- Run only after reviewing and backing up the target database. This is a
-- standalone transaction script; do not run Prisma seed or migrate deploy.

BEGIN;

LOCK TABLE "Category", "Product", "MediaAsset", "CouponCategory"
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  canonical_root "Category"%ROWTYPE;
  canonical_child "Category"%ROWTYPE;
  hirdavat "Category"%ROWTYPE;
  duplicate_category "Category"%ROWTYPE;
  environment_category "Category"%ROWTYPE;
  duplicate_product_count INTEGER;
  child_count INTEGER;
  media_count INTEGER;
  coupon_count INTEGER;
  unexpected_reference RECORD;
BEGIN
  SELECT * INTO canonical_root
  FROM "Category"
  WHERE "id" = 'cmvhvw1bu0001e8tevhv5m77l';
  IF NOT FOUND
    OR canonical_root."name" <> 'iş güvenliği ekipmanları'
    OR canonical_root."slug" <> 'is-guvenligi-ekipmanlar'
    OR canonical_root."parentId" IS NOT NULL THEN
    RAISE EXCEPTION 'Canonical root ID, name, slug, or parent relationship did not match the reviewed record.';
  END IF;

  SELECT * INTO canonical_child
  FROM "Category"
  WHERE "id" = 'cmvhw63wn0007e8te2hfdgcqm';
  IF NOT FOUND
    OR canonical_child."name" <> 'Çalışan güvenliği'
    OR canonical_child."slug" <> 'cal-san-guvenligi'
    OR canonical_child."parentId" <> canonical_root."id" THEN
    RAISE EXCEPTION 'Canonical child ID, name, slug, or parent relationship did not match the reviewed record.';
  END IF;

  SELECT * INTO hirdavat
  FROM "Category"
  WHERE "id" = 'cmun872kv003h3pfro23prpuk';
  IF NOT FOUND
    OR hirdavat."name" <> 'Hırdavat'
    OR hirdavat."slug" <> 'hirdavat'
    OR hirdavat."parentId" IS NOT NULL THEN
    RAISE EXCEPTION 'Expected Hırdavat parent record was not found in its reviewed state.';
  END IF;

  SELECT * INTO duplicate_category
  FROM "Category"
  WHERE "id" = 'cmun872lr00473pfrlxyfgkf7';
  IF NOT FOUND
    OR duplicate_category."name" <> 'İş Güvenliği Ekipmanları'
    OR duplicate_category."slug" <> 'is-guvenligi-ekipmanlari'
    OR duplicate_category."parentId" <> hirdavat."id" THEN
    RAISE EXCEPTION 'Duplicate category ID, name, slug, or parent relationship did not match the reviewed record.';
  END IF;

  SELECT COUNT(*) INTO duplicate_product_count
  FROM "Product"
  WHERE "categoryId" = duplicate_category."id";
  IF duplicate_product_count <> 2
    OR (SELECT COUNT(*) FROM "Product"
        WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
          AND "categoryId" = duplicate_category."id") <> 2 THEN
    RAISE EXCEPTION 'Expected exactly the two reviewed products to reference the duplicate category; found % assigned products.', duplicate_product_count;
  END IF;

  SELECT COUNT(*) INTO child_count
  FROM "Category"
  WHERE "parentId" = duplicate_category."id";
  SELECT COUNT(*) INTO media_count
  FROM "MediaAsset"
  WHERE "categoryId" = duplicate_category."id";
  SELECT COUNT(*) INTO coupon_count
  FROM "CouponCategory"
  WHERE "categoryId" = duplicate_category."id";
  IF child_count <> 0 OR media_count <> 0 OR coupon_count <> 0 THEN
    RAISE EXCEPTION 'Duplicate category has unexpected references before reconciliation (children %, media assets %, coupon links %).',
      child_count, media_count, coupon_count;
  END IF;

  FOR unexpected_reference IN
    SELECT referencing_schema.nspname AS schema_name,
           referencing_relation.relname AS table_name,
           referencing_attribute.attname AS column_name
    FROM pg_constraint fk_constraint
    JOIN pg_class referencing_relation ON referencing_relation.oid = fk_constraint.conrelid
    JOIN pg_namespace referencing_schema ON referencing_schema.oid = referencing_relation.relnamespace
    JOIN LATERAL unnest(fk_constraint.conkey) AS key_column(attnum) ON TRUE
    JOIN pg_attribute referencing_attribute
      ON referencing_attribute.attrelid = referencing_relation.oid
     AND referencing_attribute.attnum = key_column.attnum
    WHERE fk_constraint.contype = 'f'
      AND fk_constraint.confrelid = '"Category"'::regclass
      AND NOT (
        (referencing_schema.nspname = current_schema() AND referencing_relation.relname = 'Category' AND referencing_attribute.attname = 'parentId')
        OR (referencing_schema.nspname = current_schema() AND referencing_relation.relname = 'Product' AND referencing_attribute.attname = 'categoryId')
        OR (referencing_schema.nspname = current_schema() AND referencing_relation.relname = 'MediaAsset' AND referencing_attribute.attname = 'categoryId')
        OR (referencing_schema.nspname = current_schema() AND referencing_relation.relname = 'CouponCategory' AND referencing_attribute.attname = 'categoryId')
      )
  LOOP
    RAISE EXCEPTION 'Unexpected foreign-key reference to Category: %.%.%.',
      unexpected_reference.schema_name, unexpected_reference.table_name, unexpected_reference.column_name;
  END LOOP;

  SELECT * INTO environment_category
  FROM "Category"
  WHERE "slug" = 'cevre-guvenligi';
  IF FOUND THEN
    IF environment_category."name" <> 'Çevre Güvenliği'
      OR environment_category."parentId" <> canonical_root."id" THEN
      RAISE EXCEPTION 'Slug cevre-guvenligi already exists with an unexpected name or parent; no category was created.';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM "Category"
      WHERE LOWER("name") = LOWER('Çevre Güvenliği')
    ) THEN
      RAISE EXCEPTION 'A Çevre Güvenliği category already exists under a different slug; no category was created.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM "Category"
      WHERE "id" = 'reconcile-cevre-guvenligi-20261022'
    ) THEN
      RAISE EXCEPTION 'Reserved environment category ID is already in use.';
    END IF;
  END IF;
END $$;

UPDATE "Product"
SET "categoryId" = 'cmvhw63wn0007e8te2hfdgcqm',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
  AND "categoryId" = 'cmun872lr00473pfrlxyfgkf7';

INSERT INTO "Category" (
  "id", "name", "slug", "parentId", "sortOrder", "isActive",
  "showInNavigation", "createdAt", "updatedAt"
)
SELECT
  'reconcile-cevre-guvenligi-20261022', 'Çevre Güvenliği', 'cevre-guvenligi',
  'cmvhvw1bu0001e8tevhv5m77l', 0, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "Category" WHERE "slug" = 'cevre-guvenligi'
);

DO $$
DECLARE
  duplicate_category "Category"%ROWTYPE;
  environment_category "Category"%ROWTYPE;
  updated_product_count INTEGER;
  remaining_product_count INTEGER;
  child_count INTEGER;
  media_count INTEGER;
  coupon_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO updated_product_count
  FROM "Product"
  WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
    AND "categoryId" = 'cmvhw63wn0007e8te2hfdgcqm';
  IF updated_product_count <> 2 THEN
    RAISE EXCEPTION 'Post-update verification failed: expected both reviewed products under the canonical child, found %.', updated_product_count;
  END IF;

  SELECT * INTO duplicate_category
  FROM "Category"
  WHERE "id" = 'cmun872lr00473pfrlxyfgkf7';
  SELECT COUNT(*) INTO remaining_product_count
  FROM "Product"
  WHERE "categoryId" = duplicate_category."id";
  SELECT COUNT(*) INTO child_count
  FROM "Category"
  WHERE "parentId" = duplicate_category."id";
  SELECT COUNT(*) INTO media_count
  FROM "MediaAsset"
  WHERE "categoryId" = duplicate_category."id";
  SELECT COUNT(*) INTO coupon_count
  FROM "CouponCategory"
  WHERE "categoryId" = duplicate_category."id";
  IF remaining_product_count <> 0 OR child_count <> 0 OR media_count <> 0 OR coupon_count <> 0 THEN
    RAISE EXCEPTION 'Duplicate category still has references; deletion aborted (products %, children %, media assets %, coupon links %).',
      remaining_product_count, child_count, media_count, coupon_count;
  END IF;

  DELETE FROM "Category"
  WHERE "id" = duplicate_category."id"
    AND "slug" = 'is-guvenligi-ekipmanlari'
    AND "parentId" = 'cmun872kv003h3pfro23prpuk';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duplicate category was not deleted because its reviewed identity or parent changed.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = 'cmvhvw1bu0001e8tevhv5m77l'
      AND "name" = 'iş güvenliği ekipmanları'
      AND "slug" = 'is-guvenligi-ekipmanlar'
      AND "parentId" IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = 'cmvhw63wn0007e8te2hfdgcqm'
      AND "name" = 'Çalışan güvenliği'
      AND "slug" = 'cal-san-guvenligi'
      AND "parentId" = 'cmvhvw1bu0001e8tevhv5m77l'
  ) THEN
    RAISE EXCEPTION 'Post-delete verification failed: canonical category records changed unexpectedly.';
  END IF;

  SELECT * INTO environment_category
  FROM "Category"
  WHERE "slug" = 'cevre-guvenligi';
  IF NOT FOUND
    OR environment_category."name" <> 'Çevre Güvenliği'
    OR environment_category."parentId" <> 'cmvhvw1bu0001e8tevhv5m77l' THEN
    RAISE EXCEPTION 'Post-reconciliation verification failed for Çevre Güvenliği.';
  END IF;
END $$;

COMMIT;
