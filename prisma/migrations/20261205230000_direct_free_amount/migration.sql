-- Direct transfers of any amount: the amount is unknown (0) until the transfer is verified.
-- Every other deposit, and every confirmed one, must still be strictly positive.
ALTER TABLE "demo_deposits" DROP CONSTRAINT "demo_deposits_amount_positive";
ALTER TABLE "demo_deposits" ADD CONSTRAINT "demo_deposits_amount_positive"
  CHECK ("amount" > 0 OR ("amount" = 0 AND "method" = 'CRYPTO_DIRECT' AND "status" <> 'CONFIRMED'));
