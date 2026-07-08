-- AlterTable
ALTER TABLE "MetricSnapshot" ALTER COLUMN "entityId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "MetricSnapshot_dataSourceId_date_entityType_entityId_key" ON "MetricSnapshot"("dataSourceId", "date", "entityType", "entityId");
