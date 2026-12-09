ALTER TABLE "MediaAsset" ADD COLUMN "mimeType" TEXT NOT NULL DEFAULT 'image/webp';
ALTER TABLE "Property"
  ADD COLUMN "video" TEXT,
  ADD COLUMN "sizeSqm" INTEGER,
  ADD COLUMN "creationKey" TEXT,
  ADD CHECK ("sizeSqm" IS NULL OR "sizeSqm" BETWEEN 1 AND 100000);
CREATE UNIQUE INDEX "Property_ownerId_creationKey_key" ON "Property" ("ownerId","creationKey");
CREATE TABLE "ListingProgress" (
  "ownerId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "key" TEXT NOT NULL,
  "propertyId" TEXT,
  "step" INTEGER NOT NULL CHECK ("step" BETWEEN 0 AND 5),
  "values" JSONB NOT NULL,
  "photos" TEXT[] NOT NULL,
  "video" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
