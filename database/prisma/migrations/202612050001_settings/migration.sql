CREATE TABLE "PlatformSettings" (
  "id" TEXT PRIMARY KEY DEFAULT 'marketplace',
  "ownerApprovalHours" INTEGER NOT NULL DEFAULT 24 CHECK ("ownerApprovalHours" BETWEEN 1 AND 72),
  "paymentHoldHours" INTEGER NOT NULL DEFAULT 12 CHECK ("paymentHoldHours" BETWEEN 1 AND 48),
  "budgetTolerance" INTEGER NOT NULL DEFAULT 10 CHECK ("budgetTolerance" BETWEEN 0 AND 10)
);
INSERT INTO "PlatformSettings" ("id") VALUES ('marketplace');
