-- Phase 2: Weekly Recurring Booking Series (BE-040) and Open Matches (BE-041)

-- CreateEnum
CREATE TYPE "BookingSeriesStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OpenMatchStatus" AS ENUM ('OPEN', 'FULL', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SkillLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'OPEN');

-- CreateEnum
CREATE TYPE "OpenMatchParticipantStatus" AS ENUM ('JOINED', 'LEFT');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "seriesId" UUID;

-- CreateTable
CREATE TABLE "BookingSeries" (
    "id" UUID NOT NULL,
    "venueId" UUID NOT NULL,
    "courtId" UUID NOT NULL,
    "createdByUserId" UUID NOT NULL,
    "guestName" TEXT NOT NULL,
    "guestPhone" TEXT,
    "notes" TEXT,
    "dayOfWeek" INTEGER NOT NULL,
    "startDate" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "weeksCount" INTEGER NOT NULL,
    "exceptionDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "BookingSeriesStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BookingSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpenMatch" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "hostUserId" UUID NOT NULL,
    "skillLevel" "SkillLevel" NOT NULL DEFAULT 'OPEN',
    "title" TEXT,
    "notes" TEXT,
    "maxPlayers" INTEGER NOT NULL,
    "pricePerPlayerCents" INTEGER NOT NULL,
    "status" "OpenMatchStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OpenMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpenMatchParticipant" (
    "id" UUID NOT NULL,
    "openMatchId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "isHost" BOOLEAN NOT NULL DEFAULT false,
    "shareAmountCents" INTEGER NOT NULL,
    "paidShareCents" INTEGER NOT NULL DEFAULT 0,
    "status" "OpenMatchParticipantStatus" NOT NULL DEFAULT 'JOINED',
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OpenMatchParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Booking_seriesId_idx" ON "Booking"("seriesId");

-- CreateIndex
CREATE INDEX "BookingSeries_venueId_status_idx" ON "BookingSeries"("venueId", "status");

-- CreateIndex
CREATE INDEX "BookingSeries_courtId_idx" ON "BookingSeries"("courtId");

-- CreateIndex
CREATE INDEX "BookingSeries_createdByUserId_idx" ON "BookingSeries"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "OpenMatch_bookingId_key" ON "OpenMatch"("bookingId");

-- CreateIndex
CREATE INDEX "OpenMatch_status_idx" ON "OpenMatch"("status");

-- CreateIndex
CREATE INDEX "OpenMatch_hostUserId_idx" ON "OpenMatch"("hostUserId");

-- CreateIndex
CREATE INDEX "OpenMatch_skillLevel_status_idx" ON "OpenMatch"("skillLevel", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OpenMatchParticipant_openMatchId_userId_key" ON "OpenMatchParticipant"("openMatchId", "userId");

-- CreateIndex
CREATE INDEX "OpenMatchParticipant_openMatchId_status_idx" ON "OpenMatchParticipant"("openMatchId", "status");

-- CreateIndex
CREATE INDEX "OpenMatchParticipant_userId_idx" ON "OpenMatchParticipant"("userId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "BookingSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeries" ADD CONSTRAINT "BookingSeries_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeries" ADD CONSTRAINT "BookingSeries_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeries" ADD CONSTRAINT "BookingSeries_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenMatch" ADD CONSTRAINT "OpenMatch_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenMatch" ADD CONSTRAINT "OpenMatch_hostUserId_fkey" FOREIGN KEY ("hostUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenMatchParticipant" ADD CONSTRAINT "OpenMatchParticipant_openMatchId_fkey" FOREIGN KEY ("openMatchId") REFERENCES "OpenMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenMatchParticipant" ADD CONSTRAINT "OpenMatchParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
