BEGIN;

LOCK TABLE "Category", "Product"
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  hardware_category "Category"%ROWTYPE;
  safety_category "Category"%ROWTYPE;
  employee_safety_category "Category"%ROWTYPE;
  environment_safety_category "Category"%ROWTYPE;
  affected_rows INTEGER;
  product_count INTEGER;
  expected_product_count INTEGER;
  child_count INTEGER;
BEGIN
  SELECT * INTO hardware_category
  FROM "Category"
  WHERE "id" = 'cmun872kv003h3pfro23prpuk';
  IF NOT FOUND
    OR hardware_category."name" <> 'Hırdavat'
    OR hardware_category."slug" <> 'hirdavat'
    OR hardware_category."parentId" IS NOT NULL THEN
    RAISE EXCEPTION 'Expected Hırdavat root cmun872kv003h3pfro23prpuk with slug hirdavat was not found in its reviewed state.';
  END IF;

  SELECT * INTO safety_category
  FROM "Category"
  WHERE "id" = 'cmun872lr00473pfrlxyfgkf7';
  IF NOT FOUND
    OR safety_category."name" <> 'İş Güvenliği Ekipmanları'
    OR safety_category."slug" <> 'is-guvenligi-ekipmanlari'
    OR safety_category."parentId" IS DISTINCT FROM hardware_category."id" THEN
    RAISE EXCEPTION 'Expected existing İş Güvenliği Ekipmanları category cmun872lr00473pfrlxyfgkf7 under Hırdavat was not found in its reviewed state.';
  END IF;

  SELECT * INTO employee_safety_category
  FROM "Category"
  WHERE "id" = 'cmvi5m84v0001uffvasvtobk3';
  IF NOT FOUND
    OR employee_safety_category."name" <> 'Çalışan güvenliği'
    OR employee_safety_category."slug" <> 'cal-san-guvenligi'
    OR employee_safety_category."parentId" IS DISTINCT FROM safety_category."id" THEN
    RAISE EXCEPTION 'Expected Çalışan güvenliği category cmvi5m84v0001uffvasvtobk3 under İş Güvenliği Ekipmanları was not found in its reviewed state.';
  END IF;

  SELECT * INTO environment_safety_category
  FROM "Category"
  WHERE "id" = 'cmvi5mmbc0005uffvc1pgaslj';
  IF NOT FOUND
    OR environment_safety_category."name" <> 'Çevre Güvenliği'
    OR environment_safety_category."slug" <> 'cevre-guvenligi'
    OR environment_safety_category."parentId" IS DISTINCT FROM safety_category."id" THEN
    RAISE EXCEPTION 'Expected Çevre Güvenliği category cmvi5mmbc0005uffvc1pgaslj under İş Güvenliği Ekipmanları was not found in its reviewed state.';
  END IF;

  SELECT COUNT(*) INTO child_count
  FROM "Category"
  WHERE "parentId" = safety_category."id";
  IF child_count <> 2 THEN
    RAISE EXCEPTION 'Expected exactly the two reviewed safety child categories; found % children.', child_count;
  END IF;

  SELECT COUNT(*) INTO product_count
  FROM "Product"
  WHERE "categoryId" = safety_category."id";
  SELECT COUNT(*) INTO expected_product_count
  FROM "Product"
  WHERE "categoryId" = safety_category."id"
    AND (
      ("id" = 'cmunoydeu004fp5jaficbuhy6' AND "name" = 'Çerçeveli Havalandırmalı Mühendis Bareti')
      OR ("id" = 'cmunoydew004hp5jasnffgatc' AND "name" = 'S3 SRC Kompozit Burunlu Su Geçirmez İş Ayakkabısı')
    );
  IF product_count <> 3 OR expected_product_count <> 2 THEN
    RAISE EXCEPTION 'Expected three products on the existing safety category, including the two reviewed product IDs; found % total and % expected.',
      product_count, expected_product_count;
  END IF;

  UPDATE "Category"
  SET "parentId" = NULL,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = safety_category."id"
    AND "name" = 'İş Güvenliği Ekipmanları'
    AND "slug" = 'is-guvenligi-ekipmanlari'
    AND "parentId" = hardware_category."id";
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 1 THEN
    RAISE EXCEPTION 'Expected to promote exactly one existing İş Güvenliği Ekipmanları category; updated % rows.', affected_rows;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = safety_category."id"
      AND "name" = 'İş Güvenliği Ekipmanları'
      AND "slug" = 'is-guvenligi-ekipmanlari'
      AND "parentId" IS NULL
  ) THEN
    RAISE EXCEPTION 'Post-update verification failed: İş Güvenliği Ekipmanları is not a root category.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = employee_safety_category."id"
      AND "name" = 'Çalışan güvenliği'
      AND "slug" = 'cal-san-guvenligi'
      AND "parentId" = safety_category."id"
  ) OR NOT EXISTS (
    SELECT 1 FROM "Category"
    WHERE "id" = environment_safety_category."id"
      AND "name" = 'Çevre Güvenliği'
      AND "slug" = 'cevre-guvenligi'
      AND "parentId" = safety_category."id"
  ) THEN
    RAISE EXCEPTION 'Post-update verification failed: the existing safety child IDs or parent relationships changed.';
  END IF;

  IF (SELECT COUNT(*) FROM "Product" WHERE "categoryId" = safety_category."id") <> 3
    OR (SELECT COUNT(*) FROM "Product"
        WHERE "categoryId" = safety_category."id"
          AND "id" IN ('cmunoydeu004fp5jaficbuhy6', 'cmunoydew004hp5jasnffgatc')) <> 2 THEN
    RAISE EXCEPTION 'Post-update verification failed: product category assignments changed unexpectedly.';
  END IF;
END $$;

COMMIT;
