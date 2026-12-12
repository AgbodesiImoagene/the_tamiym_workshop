-- CreateIndex
CREATE INDEX "audit_logs_occurredAt_id_idx" ON "audit_logs"("occurredAt" DESC, "id" DESC);
