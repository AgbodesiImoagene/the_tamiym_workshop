-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "providerRequestedAt" TIMESTAMP(3);

-- Refunds already in flight may have been sent to Paystack: never send them again.
UPDATE "refunds" SET "providerRequestedAt" = "createdAt"
WHERE "status" IN ('INITIATED', 'PROCESSING', 'NEEDS_ATTENTION');
