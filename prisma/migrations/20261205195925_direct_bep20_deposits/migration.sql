-- AlterEnum
ALTER TYPE "DemoPaymentMethod" ADD VALUE 'CRYPTO_DIRECT';

-- AlterTable
ALTER TABLE "demo_deposits" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "network" TEXT,
ADD COLUMN     "txHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "demo_deposits_txHash_key" ON "demo_deposits"("txHash");


-- A transaction hash is stored lower-case, 0x + 64 hex characters, and can back one deposit only.
ALTER TABLE "demo_deposits" ADD CONSTRAINT "demo_deposits_txhash_format" CHECK ("txHash" IS NULL OR "txHash" ~ '^0x[0-9a-f]{64}$');
