ALTER TYPE "ListingStatus" ADD VALUE 'SUSPENDED';
ALTER TABLE "HomepageContent" ADD COLUMN "sections" JSONB;
ALTER TABLE "AdminAudit" ADD COLUMN "details" JSONB;
ALTER TABLE "SupportTicket" ADD COLUMN "propertyId" TEXT;
