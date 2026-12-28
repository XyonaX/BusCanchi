-- CreateTable
CREATE TABLE "VenueDailyStats" (
    "id" UUID NOT NULL,
    "venueId" UUID NOT NULL,
    "courtId" UUID NOT NULL,
    "sport" "SportType" NOT NULL,
    "statDate" DATE NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "bookedSlotMinutes" INTEGER NOT NULL DEFAULT 0,
    "availableSlotMinutes" INTEGER NOT NULL DEFAULT 0,
    "totalBookings" INTEGER NOT NULL DEFAULT 0,
    "confirmedBookings" INTEGER NOT NULL DEFAULT 0,
    "cancelledBookings" INTEGER NOT NULL DEFAULT 0,
    "noShowBookings" INTEGER NOT NULL DEFAULT 0,
    "confirmedRevenueCents" BIGINT NOT NULL DEFAULT 0,
    "collectedOnlineCents" BIGINT NOT NULL DEFAULT 0,
    "collectedAtClubCents" BIGINT NOT NULL DEFAULT 0,
    "pendingBalanceCents" BIGINT NOT NULL DEFAULT 0,
    "mercadoPagoCents" BIGINT NOT NULL DEFAULT 0,
    "cashCents" BIGINT NOT NULL DEFAULT 0,
    "transferCents" BIGINT NOT NULL DEFAULT 0,
    "cardCents" BIGINT NOT NULL DEFAULT 0,
    "hourlyBreakdown" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VenueDailyStats_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VenueDailyStats_dayOfWeek_check" CHECK ("dayOfWeek" >= 0 AND "dayOfWeek" <= 6)
);

-- CreateIndex
CREATE UNIQUE INDEX "VenueDailyStats_courtId_statDate_key" ON "VenueDailyStats"("courtId", "statDate");

-- CreateIndex
CREATE INDEX "VenueDailyStats_venueId_statDate_idx" ON "VenueDailyStats"("venueId", "statDate");

-- CreateIndex
CREATE INDEX "VenueDailyStats_venueId_sport_statDate_idx" ON "VenueDailyStats"("venueId", "sport", "statDate");

-- CreateIndex
CREATE INDEX "VenueDailyStats_statDate_idx" ON "VenueDailyStats"("statDate");

-- AddForeignKey
ALTER TABLE "VenueDailyStats" ADD CONSTRAINT "VenueDailyStats_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenueDailyStats" ADD CONSTRAINT "VenueDailyStats_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE CASCADE ON UPDATE CASCADE;
