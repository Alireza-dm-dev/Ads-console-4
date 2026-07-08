-- CreateTable
CREATE TABLE "CampaignContext" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "purpose" TEXT,
    "targetAudience" TEXT,
    "targetOffer" TEXT,
    "targetLocation" TEXT,
    "conversionGoal" TEXT,
    "acceptableCpa" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignContext_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CampaignContext_brandId_idx" ON "CampaignContext"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignContext_brandId_campaignId_key" ON "CampaignContext"("brandId", "campaignId");

-- AddForeignKey
ALTER TABLE "CampaignContext" ADD CONSTRAINT "CampaignContext_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
