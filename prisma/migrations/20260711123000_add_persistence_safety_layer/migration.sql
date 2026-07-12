-- This migration is intentionally additive. Existing project and manuscript rows
-- remain in place, and every existing manuscript receives an immutable revision-1
-- snapshot before the new persistence layer is used.

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "deletedAt" DATETIME;

-- AlterTable
ALTER TABLE "Manuscript" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "Manuscript" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ManuscriptVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "manuscriptId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'save',
    "actorId" TEXT,
    "chapterNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "contentHtml" TEXT,
    "contentJson" TEXT,
    "editorSettings" TEXT,
    "memo" TEXT NOT NULL DEFAULT '',
    "deletedAt" DATETIME,
    "restoredFromVersionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ManuscriptVersion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ManuscriptVersion_manuscriptId_fkey" FOREIGN KEY ("manuscriptId") REFERENCES "Manuscript" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OperationalFeatureFlag" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT NOT NULL DEFAULT '',
    "updatedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "OperationalEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventType" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "actorId" TEXT,
    "projectId" TEXT,
    "manuscriptId" TEXT,
    "versionId" TEXT,
    "requestId" TEXT,
    "featureKey" TEXT,
    "deploymentVersion" TEXT,
    "errorCode" TEXT,
    "durationMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Backfill each current manuscript as revision 1. Deterministic identifiers make
-- the provenance explicit without deriving or logging any manuscript content.
INSERT INTO "ManuscriptVersion" (
    "id",
    "projectId",
    "manuscriptId",
    "revision",
    "requestId",
    "source",
    "actorId",
    "chapterNumber",
    "title",
    "body",
    "contentHtml",
    "contentJson",
    "editorSettings",
    "memo",
    "deletedAt",
    "restoredFromVersionId",
    "createdAt"
)
SELECT
    'migration-initial-version:' || "id",
    "projectId",
    "id",
    1,
    'migration:initial-version:' || "id",
    'migration_backfill',
    NULL,
    "chapterNumber",
    "title",
    "body",
    "contentHtml",
    "contentJson",
    "editorSettings",
    "memo",
    NULL,
    NULL,
    "updatedAt"
FROM "Manuscript";

-- CreateIndex
CREATE UNIQUE INDEX "ManuscriptVersion_requestId_key" ON "ManuscriptVersion"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ManuscriptVersion_manuscriptId_revision_key" ON "ManuscriptVersion"("manuscriptId", "revision");

-- CreateIndex
CREATE INDEX "ManuscriptVersion_projectId_manuscriptId_createdAt_idx" ON "ManuscriptVersion"("projectId", "manuscriptId", "createdAt");

-- CreateIndex
CREATE INDEX "ManuscriptVersion_actorId_createdAt_idx" ON "ManuscriptVersion"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "Manuscript_projectId_deletedAt_chapterNumber_idx" ON "Manuscript"("projectId", "deletedAt", "chapterNumber");

-- CreateIndex
CREATE INDEX "OperationalEvent_eventType_createdAt_idx" ON "OperationalEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_outcome_createdAt_idx" ON "OperationalEvent"("outcome", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_projectId_createdAt_idx" ON "OperationalEvent"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_manuscriptId_createdAt_idx" ON "OperationalEvent"("manuscriptId", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_requestId_idx" ON "OperationalEvent"("requestId");

-- CreateIndex
CREATE INDEX "OperationalEvent_featureKey_createdAt_idx" ON "OperationalEvent"("featureKey", "createdAt");
