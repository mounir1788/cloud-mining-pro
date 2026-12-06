-- BaridiMob (Algérie Poste) deposits and withdrawals in DZD, and one payout reference per withdrawal.
-- AlterEnum
ALTER TYPE "DemoPaymentMethod" ADD VALUE 'BARIDIMOB';

-- AlterEnum
ALTER TYPE "DemoWithdrawalMethod" ADD VALUE 'BARIDIMOB';

-- AlterTable
ALTER TABLE "demo_deposits" ADD COLUMN     "exchangeRate" DECIMAL(20,8),
ADD COLUMN     "fiatAmount" DECIMAL(20,2),
ADD COLUMN     "fiatCurrency" TEXT;

-- AlterTable
ALTER TABLE "demo_withdrawals" ADD COLUMN     "exchangeRate" DECIMAL(20,8),
ADD COLUMN     "fiatAmount" DECIMAL(20,2),
ADD COLUMN     "fiatCurrency" TEXT,
ADD COLUMN     "payoutName" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "demo_withdrawals_payoutReference_key" ON "demo_withdrawals"("payoutReference");

