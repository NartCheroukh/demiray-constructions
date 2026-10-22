BEGIN;

LOCK TABLE "Category", "Product", "MediaAsset", "CouponCategory"
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  canonical_root "Category"%ROWTYPE;
  canonical_child "Category"%ROWTYPE;
  environment_category "Category"%ROWTYPE;
  hirdavat "Category"%ROWTYPE;
  duplicate_category "Category"%ROWTYPE;
  product_count INTEGER;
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
    RAISE EXCEPTION 'Canonical safety root does not match the reviewed ID, name, slug, or parent.';
  END IF;

  SELECT * INTO canonical_child
  FROM "Category"
  WHERE "id" = 'cmvhw63wn0007e8te2hfdgcqm';
  IF NOT FOUND
    OR canonical_child."name" <> 'Çalışan güvenliği'
    OR canonical_child."slug" <> 'cal-san-guvenligi'
    OR canonical_child."parentId" <> canonical_root."id" THEN
    RAISE EXCEPTION 'Canonical Çalışan güvenliği category does not match its reviewed identity or parent.';
  END IF;

  SELECT * INTO environment_category
  FROM "Category"
  WHERE "id" = 'cmvjalp3c000111daymrvp63d';
  IF NOT FOUND
    OR environment_category."name" <> 'Çevre güvenliği'
    OR environment_category."slug" <> 'cevre-guvenligi'
    OR environment_category."parentId" <> canonical_root."id" THEN
    RAISE EXCEPTION 'Canonical Çevre güvenliği category does not match its reviewed ID, exact name, slug, or parent.';
  END IF;

  SELECT * INTO hirdavat
  FROM "Category"
  WHERE "id" = 'cmun872kv003h3pfro23prpuk';
  IF NOT FOUND
    OR hirdavat."name" <> 'Hırdavat'
    OR hirdavat."slug" <> 'hirdavat'
    OR hirdavat."parentId" IS NOT NULL THEN
    RAISE EXCEPTION 'Expected Hırdavat root does not match the reviewed ID, name, slug, or parent.';
  END IF;

  SELECT * INTO duplicate_category
  FROM "Category"
  WHERE "id" = 'cmun872lr00473pfrlxyfgkf7';
  IF NOT FOUND
    OR duplicate_category."name" <> 'İş Güvenliği Ekipmanları'
    OR duplicate_category."slug" <> 'is-guvenligi-ekipmanlari'
    OR duplicate_category."parentId" <> hirdavat."id" THEN
    RAISE EXCEPTION 'Duplicate Hırdavat child does not match the reviewed ID, name, slug, or parent.';
  END IF;

  SELECT COUNT(*) INTO product_count
  FROM "Product"
  WHERE "categoryId" = duplicate_category."id";
  IF product_count <> 2
    OR (SELECT COUNT(*) FROM "Product"
        WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
          AND "categoryId" = duplicate_category."id") <> 2 THEN
    RAISE EXCEPTION 'Expected exactly the two reviewed products on the duplicate category; found % products.', product_count;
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
    RAISE EXCEPTION 'Duplicate category has unexpected references (children %, media assets %, coupon links %).',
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
END $$;

UPDATE "Product"
SET "categoryId" = 'cmvhw63wn0007e8te2hfdgcqm',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
  AND "categoryId" = 'cmun872lr00473pfrlxyfgkf7';

DO $$
DECLARE
  duplicate_category "Category"%ROWTYPE;
  product_count INTEGER;
  child_count INTEGER;
  media_count INTEGER;
  coupon_count INTEGER;
  moved_product_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO moved_product_count
  FROM "Product"
  WHERE "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')
    AND "categoryId" = 'cmvhw63wn0007e8te2hfdgcqm';
  IF moved_product_count <> 2 THEN
    RAISE EXCEPTION 'Product reassignment verification failed: expected both products on Çalışan güvenliği, found %.', moved_product_count;
  END IF;

  SELECT * INTO duplicate_category
  FROM "Category"
  WHERE "id" = 'cmun872lr00473pfrlxyfgkf7';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duplicate category disappeared before reference verification.';
  END IF;

  SELECT COUNT(*) INTO product_count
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
  IF product_count <> 0 OR child_count <> 0 OR media_count <> 0 OR coupon_count <> 0 THEN
    RAISE EXCEPTION 'Duplicate category still has references; deletion aborted (products %, children %, media assets %, coupon links %).',
      product_count, child_count, media_count, coupon_count;
  END IF;

  DELETE FROM "Category"
  WHERE "id" = duplicate_category."id"
    AND "name" = 'İş Güvenliği Ekipmanları'
    AND "slug" = 'is-guvenligi-ekipmanlari'
    AND "parentId" = 'cmun872kv003h3pfro23prpuk';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duplicate category no longer matches its reviewed identity; deletion aborted.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = 'cmun872lr00473pfrlxyfgkf7'
  ) THEN
    RAISE EXCEPTION 'Duplicate category still exists after deletion.';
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
  ) OR NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = 'cmvjalp3c000111daymrvp63d'
      AND "name" = 'Çevre güvenliği'
      AND "slug" = 'cevre-guvenligi'
      AND "parentId" = 'cmvhvw1bu0001e8tevhv5m77l'
  ) THEN
    RAISE EXCEPTION 'Canonical safety category hierarchy changed unexpectedly; transaction aborted.';
  END IF;
END $$;

COMMIT;
