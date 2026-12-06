-- Exchange record that credited a direct deposit (e.g. "binance:<id>"): one exchange deposit credits one deposit.
ALTER TABLE "demo_deposits" ADD COLUMN "externalRef" TEXT;

CREATE UNIQUE INDEX "demo_deposits_externalRef_key" ON "demo_deposits"("externalRef");
