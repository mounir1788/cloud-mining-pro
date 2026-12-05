-- DropIndex
DROP INDEX "ledger_entries_walletId_createdAt_idx";

-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "seq" BIGSERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_seq_key" ON "ledger_entries"("seq");

-- CreateIndex
CREATE INDEX "ledger_entries_walletId_seq_idx" ON "ledger_entries"("walletId", "seq");

