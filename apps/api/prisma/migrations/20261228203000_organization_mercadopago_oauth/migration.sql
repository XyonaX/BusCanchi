-- AlterTable
ALTER TABLE "Organization"
ADD COLUMN "mpUserId" TEXT,
ADD COLUMN "mpPublicKey" TEXT,
ADD COLUMN "mpAccessTokenEnc" TEXT,
ADD COLUMN "mpRefreshTokenEnc" TEXT,
ADD COLUMN "mpTokenExpiresAt" TIMESTAMPTZ(3),
ADD COLUMN "mpLiveMode" BOOLEAN,
ADD COLUMN "mpConnectedAt" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "Organization_mpUserId_idx" ON "Organization"("mpUserId");
