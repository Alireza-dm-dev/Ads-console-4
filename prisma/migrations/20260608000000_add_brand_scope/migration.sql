-- Brand/Project scope foundation.
--
-- Inserts a `Brand` layer between `User` and the marketing-data tables.
-- Existing rows can't take a required `brandId` with no value to backfill
-- from, so this migration: (1) creates `Brand`, (2) gives every existing
-- user a "Demo Brand" to own their current rows, (3) adds `brandId` as a
-- nullable column, (4) backfills it — directly from `userId` where the table
-- has one, or through the parent chain for `DataSource`/`MetricSnapshot`
-- (which don't carry `userId`) — and (5) only then makes it required and
-- adds the brand-scoped constraints/indexes.

-- CreateEnum
CREATE TYPE "BrandStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "industry" TEXT,
    "country" TEXT,
    "timezone" TEXT,
    "status" "BrandStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Brand_userId_idx" ON "Brand"("userId");

-- CreateIndex
CREATE INDEX "Brand_status_idx" ON "Brand"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_userId_slug_key" ON "Brand"("userId", "slug");

-- AddForeignKey
ALTER TABLE "Brand" ADD CONSTRAINT "Brand_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: give every existing user a default brand so their existing rows have somewhere to attach.
-- Matches the seed script's "Demo Brand" / "demo-brand" so re-seeding upserts this row instead of duplicating it.
INSERT INTO "Brand" ("id", "userId", "name", "slug", "status", "createdAt", "updatedAt")
SELECT
    'brnd' || substr(md5(random()::text || clock_timestamp()::text || u."id"), 1, 21),
    u."id",
    'Demo Brand',
    'demo-brand',
    'ACTIVE',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "User" u;

-- AlterTable: add brandId as nullable so existing rows can be backfilled before it's required
ALTER TABLE "Integration" ADD COLUMN "brandId" TEXT;
ALTER TABLE "Dashboard" ADD COLUMN "brandId" TEXT;
ALTER TABLE "Rule" ADD COLUMN "brandId" TEXT;
ALTER TABLE "Insight" ADD COLUMN "brandId" TEXT;
ALTER TABLE "Report" ADD COLUMN "brandId" TEXT;
ALTER TABLE "QueryComparison" ADD COLUMN "brandId" TEXT;
ALTER TABLE "DataSource" ADD COLUMN "brandId" TEXT;
ALTER TABLE "MetricSnapshot" ADD COLUMN "brandId" TEXT;

-- Backfill: tables that already carry userId can resolve their owner's default brand directly
UPDATE "Integration" i SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = i."userId";
UPDATE "Dashboard" d SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = d."userId";
UPDATE "Rule" r SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = r."userId";
UPDATE "Insight" ins SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = ins."userId";
UPDATE "Report" rep SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = rep."userId";
UPDATE "QueryComparison" qc SET "brandId" = b."id" FROM "Brand" b WHERE b."userId" = qc."userId";

-- Backfill: DataSource/MetricSnapshot have no userId of their own — derive brandId through their parent chain
UPDATE "DataSource" ds SET "brandId" = i."brandId" FROM "Integration" i WHERE i."id" = ds."integrationId";
UPDATE "MetricSnapshot" ms SET "brandId" = ds."brandId" FROM "DataSource" ds WHERE ds."id" = ms."dataSourceId";

-- AlterTable: every row now has a brandId — make it required
ALTER TABLE "Integration" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "Dashboard" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "Rule" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "Insight" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "Report" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "QueryComparison" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "DataSource" ALTER COLUMN "brandId" SET NOT NULL;
ALTER TABLE "MetricSnapshot" ALTER COLUMN "brandId" SET NOT NULL;

-- DropIndex: user-scoped uniques are replaced by brand-scoped ones (a user can now own several brands,
-- each with its own same-named integration/dashboard/rule)
DROP INDEX "Dashboard_userId_name_key";
DROP INDEX "Integration_userId_platform_key";
DROP INDEX "Rule_userId_name_key";

-- CreateIndex
CREATE INDEX "Dashboard_brandId_idx" ON "Dashboard"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "Dashboard_brandId_name_key" ON "Dashboard"("brandId", "name");

-- CreateIndex
CREATE INDEX "DataSource_brandId_idx" ON "DataSource"("brandId");

-- CreateIndex
CREATE INDEX "Insight_brandId_idx" ON "Insight"("brandId");

-- CreateIndex
CREATE INDEX "Insight_brandId_status_idx" ON "Insight"("brandId", "status");

-- CreateIndex
CREATE INDEX "Integration_brandId_idx" ON "Integration"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_brandId_platform_key" ON "Integration"("brandId", "platform");

-- CreateIndex
CREATE INDEX "MetricSnapshot_brandId_idx" ON "MetricSnapshot"("brandId");

-- CreateIndex
CREATE INDEX "MetricSnapshot_brandId_date_idx" ON "MetricSnapshot"("brandId", "date");

-- CreateIndex
CREATE INDEX "QueryComparison_brandId_idx" ON "QueryComparison"("brandId");

-- CreateIndex
CREATE INDEX "QueryComparison_brandId_opportunityType_idx" ON "QueryComparison"("brandId", "opportunityType");

-- CreateIndex
CREATE INDEX "Report_brandId_idx" ON "Report"("brandId");

-- CreateIndex
CREATE INDEX "Report_brandId_reportType_idx" ON "Report"("brandId", "reportType");

-- CreateIndex
CREATE INDEX "Rule_brandId_idx" ON "Rule"("brandId");

-- CreateIndex
CREATE INDEX "Rule_brandId_isActive_idx" ON "Rule"("brandId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Rule_brandId_name_key" ON "Rule"("brandId", "name");

-- AddForeignKey
ALTER TABLE "Integration" ADD CONSTRAINT "Integration_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataSource" ADD CONSTRAINT "DataSource_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricSnapshot" ADD CONSTRAINT "MetricSnapshot_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dashboard" ADD CONSTRAINT "Dashboard_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insight" ADD CONSTRAINT "Insight_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueryComparison" ADD CONSTRAINT "QueryComparison_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
