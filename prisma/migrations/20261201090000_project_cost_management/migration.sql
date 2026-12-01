ALTER TABLE "ProjectInquiry"
DROP CONSTRAINT IF EXISTS "ProjectInquiry_categorySlug_check";
ALTER TABLE "ProjectInquiry"
ADD CONSTRAINT "ProjectInquiry_categorySlug_check"
CHECK ("categorySlug" IN ('mimari-tasarim', 'ic-mimari-tasarim', 'maliyet-yonetimi'));

ALTER TABLE "ProjectReview"
DROP CONSTRAINT IF EXISTS "ProjectReview_categorySlug_check";
ALTER TABLE "ProjectReview"
ADD CONSTRAINT "ProjectReview_categorySlug_check"
CHECK ("categorySlug" IN ('mimari-tasarim', 'ic-mimari-tasarim', 'maliyet-yonetimi'));

DO $$
DECLARE
  project_category_id TEXT;
  cost_category_id TEXT;
BEGIN
  SELECT "id" INTO project_category_id
  FROM "Category"
  WHERE "slug" = 'proje-yonetimi'
  LIMIT 1;

  IF project_category_id IS NULL THEN
    project_category_id := 'project-management-category';
    INSERT INTO "Category" ("id", "name", "slug", "sortOrder", "isActive", "showInNavigation", "createdAt", "updatedAt")
    VALUES (project_category_id, 'Proje Yönetimi', 'proje-yonetimi', 0, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  END IF;

  SELECT "id" INTO cost_category_id
  FROM "Category"
  WHERE "slug" = 'maliyet-yonetimi'
  LIMIT 1;

  IF cost_category_id IS NULL THEN
    cost_category_id := 'project-cost-management-category';
    INSERT INTO "Category" ("id", "name", "slug", "parentId", "sortOrder", "isActive", "showInNavigation", "createdAt", "updatedAt")
    VALUES (cost_category_id, 'Maliyet Yönetimi', 'maliyet-yonetimi', project_category_id, 2, TRUE, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  ELSE
    UPDATE "Category"
    SET "name" = 'Maliyet Yönetimi',
        "parentId" = project_category_id,
        "sortOrder" = 2,
        "isActive" = TRUE,
        "showInNavigation" = TRUE,
        "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = cost_category_id;
  END IF;
END $$;

INSERT INTO "SiteSetting" ("id", "key", "value", "createdAt", "updatedAt") VALUES
  ('project-page-cost-title', 'project_page_maliyet_yonetimi_title', 'Maliyet Yönetimi', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-intro', 'project_page_maliyet_yonetimi_intro', 'Proje maliyetlerini ve bütçe planlamasını birlikte yönetelim.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-request-heading', 'project_page_maliyet_yonetimi_requestHeading', 'PROJE MALİYETİNİ\nYÖNETELİM', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-request-gold', 'project_page_maliyet_yonetimi_requestHeadingGoldLine', '1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-drawing-heading', 'project_page_maliyet_yonetimi_drawingHeading', 'Maliyet Planı Hazırlayalım', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-drawing-content', 'project_page_maliyet_yonetimi_drawingContent', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-additional1', 'project_page_maliyet_yonetimi_additionalContent1', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-additional2', 'project_page_maliyet_yonetimi_additionalContent2', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-image1', 'project_page_maliyet_yonetimi_image1', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-image2', 'project_page_maliyet_yonetimi_image2', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-image3', 'project_page_maliyet_yonetimi_image3', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('project-page-cost-content', 'project_page_maliyet_yonetimi_content', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
