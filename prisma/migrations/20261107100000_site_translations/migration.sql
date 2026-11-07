CREATE TABLE "SiteTranslation" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteTranslation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SiteTranslation_source_locale_key" ON "SiteTranslation"("source", "locale");
CREATE INDEX "SiteTranslation_locale_idx" ON "SiteTranslation"("locale");
