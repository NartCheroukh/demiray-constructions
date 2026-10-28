BEGIN;

DO $$
DECLARE
  project_category_id TEXT;
  architecture_category_id TEXT;
  interior_category_id TEXT;
  project_child_count INTEGER;
  existing_category "Category"%ROWTYPE;
BEGIN
  SELECT * INTO existing_category FROM "Category" WHERE "slug" = 'proje-yonetimi';
  IF FOUND THEN
    IF existing_category."name" <> 'Proje Yönetimi' OR existing_category."parentId" IS NOT NULL THEN
      RAISE EXCEPTION 'Slug proje-yonetimi is already used by a different category.';
    END IF;
    project_category_id := existing_category."id";
    UPDATE "Category" SET "isActive" = TRUE, "showInNavigation" = TRUE, "sortOrder" = 0, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = project_category_id;
  ELSE
    project_category_id := 'project-management-category';
    INSERT INTO "Category" ("id", "name", "slug", "sortOrder", "isActive", "showInNavigation", "createdAt", "updatedAt")
    VALUES (project_category_id, 'Proje Yönetimi', 'proje-yonetimi', 0, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  END IF;

  SELECT * INTO existing_category FROM "Category" WHERE "slug" = 'mimari-tasarim';
  IF FOUND THEN
    IF existing_category."name" <> 'Mimari Tasarım' OR existing_category."parentId" IS DISTINCT FROM project_category_id THEN
      RAISE EXCEPTION 'Slug mimari-tasarim is already used by a different category.';
    END IF;
    architecture_category_id := existing_category."id";
    UPDATE "Category" SET "isActive" = TRUE, "showInNavigation" = TRUE, "sortOrder" = 1, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = architecture_category_id;
  ELSE
    architecture_category_id := 'project-architecture-category';
    INSERT INTO "Category" ("id", "name", "slug", "parentId", "sortOrder", "isActive", "showInNavigation", "createdAt", "updatedAt")
    VALUES (architecture_category_id, 'Mimari Tasarım', 'mimari-tasarim', project_category_id, 0, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  END IF;

  SELECT * INTO existing_category FROM "Category" WHERE "slug" = 'ic-mimari-tasarim';
  IF FOUND THEN
    IF existing_category."name" <> 'İç Mimari Tasarım' OR existing_category."parentId" IS DISTINCT FROM project_category_id THEN
      RAISE EXCEPTION 'Slug ic-mimari-tasarim is already used by a different category.';
    END IF;
    interior_category_id := existing_category."id";
    UPDATE "Category" SET "isActive" = TRUE, "showInNavigation" = TRUE, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = interior_category_id;
  ELSE
    interior_category_id := 'project-interior-category';
    INSERT INTO "Category" ("id", "name", "slug", "parentId", "sortOrder", "isActive", "showInNavigation", "createdAt", "updatedAt")
    VALUES (interior_category_id, 'İç Mimari Tasarım', 'ic-mimari-tasarim', project_category_id, 1, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  END IF;

  SELECT COUNT(*) INTO project_child_count FROM "Category" WHERE "parentId" = project_category_id;
  IF project_child_count <> 2 THEN
    RAISE EXCEPTION 'Proje Yönetimi must contain exactly the two project design categories; found % children.', project_child_count;
  END IF;
END $$;

INSERT INTO "SiteSetting" ("id", "key", "value", "createdAt", "updatedAt") VALUES
  ('project-page-architecture-title', 'project_page_mimari_tasarim_title', 'Mimari Tasarım', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-architecture-content', 'project_page_mimari_tasarim_content', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-architecture-image1', 'project_page_mimari_tasarim_image1', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-architecture-image2', 'project_page_mimari_tasarim_image2', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-interior-title', 'project_page_ic_mimari_tasarim_title', 'İç Mimari Tasarım', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-interior-content', 'project_page_ic_mimari_tasarim_content', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-interior-image1', 'project_page_ic_mimari_tasarim_image1', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-interior-image2', 'project_page_ic_mimari_tasarim_image2', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

COMMIT;
