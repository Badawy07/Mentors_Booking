CREATE TABLE "MediaAsset" (
  "id" TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "content" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MediaAsset_ownerId_idx" ON "MediaAsset" ("ownerId");
CREATE INDEX "Property_image_status_idx" ON "Property" ("image","status");
CREATE TABLE "IdentityReview" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "legalName" TEXT NOT NULL,
  "identity" BYTEA,
  "authorization" BYTEA,
  "status" TEXT NOT NULL CHECK ("status" IN ('PENDING','APPROVED','REJECTED','RESUBMISSION_REQUIRED')),
  "note" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "IdentityReview_status_updatedAt_idx" ON "IdentityReview"("status","updatedAt");
CREATE TABLE "IdentityAudit" (
  "id" TEXT PRIMARY KEY,
  "subjectId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "IdentityAudit_subjectId_createdAt_idx" ON "IdentityAudit"("subjectId","createdAt");
CREATE TABLE "SandboxPayout" (
  "paymentId" TEXT PRIMARY KEY REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "DevelopmentDelivery" (
  "notificationId" TEXT NOT NULL REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "channel" TEXT NOT NULL CHECK ("channel" IN ('email','sms','push')),
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("notificationId","channel")
);
