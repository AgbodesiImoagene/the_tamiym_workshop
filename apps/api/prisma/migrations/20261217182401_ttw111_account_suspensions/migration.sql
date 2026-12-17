-- CreateEnum
CREATE TYPE "SuspensionOrderPolicy" AS ENUM ('DELIVER', 'FREEZE');

-- CreateEnum
CREATE TYPE "SuspensionItemKind" AS ENUM ('CAMPAIGN', 'PAYOUT', 'ORDER');

-- CreateTable
CREATE TABLE "account_suspensions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "openUserId" TEXT,
    "reason" TEXT NOT NULL,
    "orderPolicy" "SuspensionOrderPolicy" NOT NULL,
    "suspendedByUserId" TEXT NOT NULL,
    "suspendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liftedByUserId" TEXT,
    "liftedAt" TIMESTAMP(3),
    "liftReason" TEXT,

    CONSTRAINT "account_suspensions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_suspension_items" (
    "id" TEXT NOT NULL,
    "suspensionId" TEXT NOT NULL,
    "kind" "SuspensionItemKind" NOT NULL,
    "targetId" TEXT NOT NULL,
    "previousStatus" TEXT NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "releasedByUserId" TEXT,

    CONSTRAINT "account_suspension_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_suspensions_openUserId_key" ON "account_suspensions"("openUserId");

-- CreateIndex
CREATE INDEX "account_suspensions_userId_idx" ON "account_suspensions"("userId");

-- CreateIndex
CREATE INDEX "account_suspension_items_kind_targetId_idx" ON "account_suspension_items"("kind", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "account_suspension_items_suspensionId_kind_targetId_key" ON "account_suspension_items"("suspensionId", "kind", "targetId");

-- AddForeignKey
ALTER TABLE "account_suspensions" ADD CONSTRAINT "account_suspensions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_suspension_items" ADD CONSTRAINT "account_suspension_items_suspensionId_fkey" FOREIGN KEY ("suspensionId") REFERENCES "account_suspensions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
