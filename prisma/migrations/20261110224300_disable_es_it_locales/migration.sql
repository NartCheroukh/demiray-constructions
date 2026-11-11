UPDATE "SiteLocale"
SET "isActive" = FALSE,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" IN ('es', 'it')
  AND "isActive" = TRUE;
