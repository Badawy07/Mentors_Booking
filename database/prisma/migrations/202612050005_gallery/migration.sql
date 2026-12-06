ALTER TABLE "Property" ADD COLUMN "gallery" TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX "Property_gallery_idx" ON "Property" USING GIN ("gallery");
