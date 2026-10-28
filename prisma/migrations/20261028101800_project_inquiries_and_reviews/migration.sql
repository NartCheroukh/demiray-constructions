CREATE TABLE "ProjectInquiry" (
  "id" TEXT NOT NULL,
  "categorySlug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "surname" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "internalNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectInquiry_categorySlug_check" CHECK ("categorySlug" IN ('mimari-tasarim', 'ic-mimari-tasarim')),
  CONSTRAINT "ProjectInquiry_status_check" CHECK ("status" IN ('NEW', 'REVIEWING', 'ANSWERED', 'COMPLETED')),
  CONSTRAINT "ProjectInquiry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProjectInquiry_categorySlug_status_createdAt_idx"
  ON "ProjectInquiry"("categorySlug", "status", "createdAt");

CREATE TABLE "ProjectInquiryAttachment" (
  "id" TEXT NOT NULL,
  "inquiryId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "fileSize" INTEGER NOT NULL,
  CONSTRAINT "ProjectInquiryAttachment_fileSize_check" CHECK ("fileSize" > 0),
  CONSTRAINT "ProjectInquiryAttachment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectInquiryAttachment_storageKey_key" UNIQUE ("storageKey"),
  CONSTRAINT "ProjectInquiryAttachment_inquiryId_fkey"
    FOREIGN KEY ("inquiryId") REFERENCES "ProjectInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ProjectInquiryAttachment_inquiryId_idx" ON "ProjectInquiryAttachment"("inquiryId");

CREATE TABLE "ProjectReview" (
  "id" TEXT NOT NULL,
  "categorySlug" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "reviewerName" TEXT,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectReview_categorySlug_check" CHECK ("categorySlug" IN ('mimari-tasarim', 'ic-mimari-tasarim')),
  CONSTRAINT "ProjectReview_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
  CONSTRAINT "ProjectReview_status_check" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')),
  CONSTRAINT "ProjectReview_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProjectReview_categorySlug_status_createdAt_idx"
  ON "ProjectReview"("categorySlug", "status", "createdAt");
