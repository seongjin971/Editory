-- AlterTable
ALTER TABLE "Project" ADD COLUMN "ownerId" TEXT REFERENCES "User"("id") ON DELETE CASCADE;

-- Backfill existing projects to the oldest existing account.
UPDATE "Project"
SET "ownerId" = (
  SELECT "id"
  FROM "User"
  ORDER BY "createdAt" ASC
  LIMIT 1
)
WHERE "ownerId" IS NULL;

-- CreateIndex
CREATE INDEX "Project_ownerId_updatedAt_idx" ON "Project"("ownerId", "updatedAt");
