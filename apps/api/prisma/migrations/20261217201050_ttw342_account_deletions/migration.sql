-- CreateTable
CREATE TABLE "account_deletions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "openUserId" TEXT,
    "reason" TEXT NOT NULL,
    "previousStatus" "UserStatus" NOT NULL,
    "deletedByUserId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purgeAfter" TIMESTAMP(3) NOT NULL,
    "restoredByUserId" TEXT,
    "restoredAt" TIMESTAMP(3),
    "erasedAt" TIMESTAMP(3),
    "filesPurgedAt" TIMESTAMP(3),
    "pendingAvatarKey" TEXT,
    "lastAttemptAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,

    CONSTRAINT "account_deletions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_deletions_openUserId_key" ON "account_deletions"("openUserId");

-- CreateIndex
CREATE INDEX "account_deletions_userId_idx" ON "account_deletions"("userId");

-- CreateIndex
CREATE INDEX "account_deletions_purgeAfter_idx" ON "account_deletions"("purgeAfter");

-- AddForeignKey
ALTER TABLE "account_deletions" ADD CONSTRAINT "account_deletions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- TTW-342 data: the deletion right goes to the Super admin only (code mirrors
-- src/auth/admin-permissions.ts). Idempotent.
-- Reversal plan: restore every open deletion first, then DROP TABLE "account_deletions" and
-- DELETE FROM "admin_role_permissions" WHERE "permission" = 'users.delete'.
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'users.delete')
ON CONFLICT DO NOTHING;
