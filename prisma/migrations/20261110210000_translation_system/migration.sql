ALTER TABLE "SiteTranslation"
ADD COLUMN "sourceHash" TEXT NOT NULL DEFAULT '',
ADD COLUMN "isManual" BOOLEAN NOT NULL DEFAULT TRUE,
ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'MANUAL',
ADD COLUMN "translatedAt" TIMESTAMP(3);

CREATE INDEX "SiteTranslation_locale_sourceHash_idx" ON "SiteTranslation"("locale", "sourceHash");

CREATE TABLE "SiteLocale" (
    "code" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SiteLocale_pkey" PRIMARY KEY ("code")
);

CREATE TABLE "TranslationLock" (
    "key" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "leaseUntil" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TranslationLock_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "TranslationError" (
    "id" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "statusCode" INTEGER,
    "message" TEXT NOT NULL,
    "traceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TranslationError_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TranslationError_createdAt_idx" ON "TranslationError"("createdAt");
CREATE INDEX "TranslationError_locale_createdAt_idx" ON "TranslationError"("locale", "createdAt");

INSERT INTO "SiteLocale" ("code", "isActive", "updatedAt") VALUES
    ('tr', TRUE, CURRENT_TIMESTAMP),
    ('en', TRUE, CURRENT_TIMESTAMP),
    ('ar', TRUE, CURRENT_TIMESTAMP),
    ('bs', TRUE, CURRENT_TIMESTAMP),
    ('hr', TRUE, CURRENT_TIMESTAMP),
    ('sr', TRUE, CURRENT_TIMESTAMP),
    ('ro', TRUE, CURRENT_TIMESTAMP),
    ('de', TRUE, CURRENT_TIMESTAMP),
    ('fr', TRUE, CURRENT_TIMESTAMP),
    ('it', TRUE, CURRENT_TIMESTAMP),
    ('es', TRUE, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
