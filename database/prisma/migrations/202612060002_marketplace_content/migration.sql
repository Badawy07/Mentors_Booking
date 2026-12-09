ALTER TABLE "Destination"
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "descriptionAr" TEXT NOT NULL DEFAULT '';

CREATE TABLE "HomepageContent" (
  "id" TEXT PRIMARY KEY,
  "headline" TEXT NOT NULL,
  "headlineAr" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "descriptionAr" TEXT NOT NULL,
  "image" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "AdminAudit" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AdminAudit_resourceId_createdAt_idx" ON "AdminAudit" ("resourceId", "createdAt");

ALTER TYPE "ListingStatus" ADD VALUE 'ARCHIVED';
ALTER TABLE "Notification"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'INFO',
  ADD COLUMN "bookingId" TEXT,
  ADD COLUMN "propertyId" TEXT;
ALTER TABLE "User" ADD COLUMN "suspendedAt" TIMESTAMP(3);
