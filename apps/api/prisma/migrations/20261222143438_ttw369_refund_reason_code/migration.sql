-- CreateEnum
CREATE TYPE "RefundReasonCode" AS ENUM ('CHANGE_OF_MIND', 'DEFECT_OR_NOT_AS_DESCRIBED', 'PRODUCTION_FAILURE', 'CARRIER_LOSS_OR_DAMAGE', 'ADDRESS_FAILURE_PLATFORM', 'DUPLICATE_OR_PRICING_ERROR', 'ADMIN_GOODWILL', 'LATE_PAYMENT_AFTER_CANCELLATION');

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "reasonCode" "RefundReasonCode";

-- Backfill, one-off (TTW-369): older rows hold "CODE: note" or "CODE" in "reason". Read the code only when the
-- text starts with exactly a known code followed by ':' or the end (the rule of splitRefundReason). Anything
-- else stays NULL; nothing is guessed and "reason" is not rewritten.
UPDATE "refunds"
SET "reasonCode" = substring(
  btrim("reason") from '^(CHANGE_OF_MIND|DEFECT_OR_NOT_AS_DESCRIBED|PRODUCTION_FAILURE|CARRIER_LOSS_OR_DAMAGE|ADDRESS_FAILURE_PLATFORM|DUPLICATE_OR_PRICING_ERROR|ADMIN_GOODWILL|LATE_PAYMENT_AFTER_CANCELLATION)(:|$)'
)::"RefundReasonCode"
WHERE "reasonCode" IS NULL
  AND btrim("reason") ~ '^(CHANGE_OF_MIND|DEFECT_OR_NOT_AS_DESCRIBED|PRODUCTION_FAILURE|CARRIER_LOSS_OR_DAMAGE|ADDRESS_FAILURE_PLATFORM|DUPLICATE_OR_PRICING_ERROR|ADMIN_GOODWILL|LATE_PAYMENT_AFTER_CANCELLATION)(:|$)';
