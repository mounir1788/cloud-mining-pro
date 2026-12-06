-- AlterEnum
ALTER TYPE "DemoPaymentMethod" ADD VALUE 'CRYPTO_GATEWAY';

-- AlterEnum
ALTER TYPE "DemoWithdrawalMethod" ADD VALUE 'CRYPTO_ADDRESS';

-- AlterTable
ALTER TABLE "demo_deposits" ADD COLUMN     "actuallyPaid" TEXT,
ADD COLUMN     "payCurrency" TEXT,
ADD COLUMN     "paymentUrl" TEXT,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "providerInvoiceId" TEXT,
ADD COLUMN     "providerPaymentId" TEXT,
ADD COLUMN     "providerStatus" TEXT;

-- AlterTable
ALTER TABLE "demo_withdrawals" ADD COLUMN     "payoutAddress" TEXT,
ADD COLUMN     "payoutNetwork" TEXT,
ADD COLUMN     "payoutReference" TEXT;

-- CreateTable
CREATE TABLE "pool_earnings" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "btcAmount" DECIMAL(20,8) NOT NULL,
    "btcUsdtRate" DECIMAL(20,8) NOT NULL,
    "grossUsdt" DECIMAL(20,8) NOT NULL,
    "feePercent" DECIMAL(6,2) NOT NULL,
    "netUsdt" DECIMAL(20,8) NOT NULL,
    "poolHashrateTh" DECIMAL(18,4) NOT NULL,
    "soldHashrateTh" DECIMAL(18,4) NOT NULL,
    "perThUsdt" DECIMAL(20,8) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pool_earnings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pool_earnings_day_key" ON "pool_earnings"("day");

-- Integrity guards for the live-mode earnings table.
ALTER TABLE "pool_earnings" ADD CONSTRAINT "pool_earnings_non_negative"
  CHECK ("btcAmount" >= 0 AND "btcUsdtRate" >= 0 AND "netUsdt" >= 0 AND "perThUsdt" >= 0 AND "poolHashrateTh" >= 0 AND "feePercent" >= 0 AND "feePercent" <= 100);
CREATE INDEX "demo_deposits_providerInvoiceId_idx" ON "demo_deposits"("providerInvoiceId");
