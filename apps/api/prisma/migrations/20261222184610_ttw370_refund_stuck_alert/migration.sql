-- CreateTable
CREATE TABLE "refund_stuck_alerts" (
    "refundId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refund_stuck_alerts_pkey" PRIMARY KEY ("refundId")
);

-- AddForeignKey
ALTER TABLE "refund_stuck_alerts" ADD CONSTRAINT "refund_stuck_alerts_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "refunds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
