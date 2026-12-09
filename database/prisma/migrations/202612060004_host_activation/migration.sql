ALTER TABLE "Session"
  ADD COLUMN "mode" "Role",
  ADD COLUMN "handoff" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE "HostApplication" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "status" TEXT NOT NULL CHECK ("status" IN ('PENDING','APPROVED','REJECTED','RESUBMISSION_REQUIRED')),
  "authorization" BYTEA,
  "note" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "HostApplication_status_updatedAt_idx" ON "HostApplication" ("status","updatedAt");
