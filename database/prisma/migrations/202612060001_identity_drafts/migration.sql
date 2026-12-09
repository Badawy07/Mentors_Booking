ALTER TABLE "IdentityReview"
  DROP CONSTRAINT "IdentityReview_status_check",
  ADD CONSTRAINT "IdentityReview_status_check"
    CHECK ("status" IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUIRED'));
