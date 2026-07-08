ALTER TABLE "AnalysisRun" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'mock';

UPDATE "AnalysisRun"
SET "provider" = 'openai'
WHERE "rawJson" LIKE '%"provider":"openai"%'
   OR "rawJson" LIKE '%"provider": "openai"%';

UPDATE "AnalysisRun"
SET "provider" = 'unknown'
WHERE "rawJson" LIKE '%"provider":"unknown"%'
   OR "rawJson" LIKE '%"provider": "unknown"%';

CREATE INDEX "AnalysisRun_provider_createdAt_idx" ON "AnalysisRun"("provider", "createdAt");
