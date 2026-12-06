ALTER TABLE "Property" ADD COLUMN "cancellationPolicy" TEXT NOT NULL DEFAULT 'MODERATE'
  CHECK ("cancellationPolicy" IN ('FLEXIBLE','MODERATE','STRICT'));
ALTER TABLE "Booking" ADD COLUMN "cancellationPolicy" TEXT NOT NULL DEFAULT 'MODERATE'
  CHECK ("cancellationPolicy" IN ('FLEXIBLE','MODERATE','STRICT'));
CREATE TABLE "Refund" (
  "id" TEXT PRIMARY KEY,
  "paymentId" TEXT NOT NULL UNIQUE REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "state" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "BookingEvent" (
  "id" TEXT PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" "BookingStatus" NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BookingEvent_bookingId_createdAt_idx" ON "BookingEvent"("bookingId", "createdAt");
