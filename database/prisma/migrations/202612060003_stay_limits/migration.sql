ALTER TABLE "Property"
  ADD COLUMN "minNights" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "maxNights" INTEGER NOT NULL DEFAULT 30,
  ADD CONSTRAINT "Property_stay_limits_check"
    CHECK ("minNights" >= 1 AND "maxNights" <= 30 AND "minNights" <= "maxNights");
