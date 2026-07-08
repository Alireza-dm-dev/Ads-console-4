-- CreateTable
CREATE TABLE "BrandDailyKpi" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "users" INTEGER,
    "sessions" INTEGER,
    "clicks" INTEGER,
    "impressions" INTEGER,
    "cost" DOUBLE PRECISION,
    "conversions" INTEGER,
    "engagedSessions" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandDailyKpi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrandDailyKpi_brandId_date_source_idx" ON "BrandDailyKpi"("brandId", "date", "source");

-- CreateIndex
CREATE UNIQUE INDEX "BrandDailyKpi_brandId_date_source_key" ON "BrandDailyKpi"("brandId", "date", "source");

-- AddForeignKey
ALTER TABLE "BrandDailyKpi" ADD CONSTRAINT "BrandDailyKpi_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
