# Live mode (`PLATFORM_MODE=live`, the deployment default)

Live mode turns the platform from a simulation into a hashrate-contract service backed by **your own
mining farm**. It removes every demo/simulation label, and it changes the money flows so that
every number shown to customers comes from real data:

| | Simulation (tests only) | Live (default in `.env.example` / Docker) |
|---|---|---|
| Banner / labels | permanent DEMO banner, “simulated” labels | removed; a risk notice on legal pages and plans |
| Starter credit | `wallet.signupDemoCredit` | **none** |
| Deposits | demo methods, auto-confirm or admin review | **NOWPayments** hosted invoice; credited only on a **signed** `finished` notification |
| Rewards | hashrate × fixed rate × multiplier | hashrate × the contract's **fixed USDT rate per TH/s**, paid only for days whose farm result is recorded |
| Sales | unlimited | capped by `live.farmCapacityTh` (global lock) **and** open only while the farm's 7-day average earnings per TH/s ≥ the plan's fixed rate |
| Withdrawals | demo methods | USDT (BEP20) to the customer's own address — checked in your Binance withdraw history when a key is set — or **BaridiMob** in DZD to the customer's RIP; operator pays it and **must** record the transfer reference |
| Welcome hashrate | always | only while capacity and coverage remain |

## Before you go live (not software)

- **Legal.** Selling hashrate contracts and holding customer balances is regulated in many countries
  (payment / e-money / virtual-asset service licensing, securities rules, consumer law, KYC/AML, tax).
  Get legal advice in your jurisdiction. The live Terms/Privacy texts (`src/i18n/legal-live.ts`)
  are a **template** to be reviewed by a lawyer (company identity, governing law, refunds, KYC).
- **Payout model.** Customers receive a fixed USDT amount per TH/s per day (the plan's
  `dailyRewardPerTh`, copied into the contract at purchase); the operator keeps the mined BTC.
  Fixed payouts are the operator's obligation whatever BTC does. To keep them backed by mining
  output and never by other customers' deposits, a plan is sold only while the farm's actual
  recorded earnings per TH/s (average of the last 7 recorded days) are at least its fixed rate.
  Promising a fixed return to the public is regulated as an investment product in many countries.
  See `docs/PRICING.md` for how the default plans were sized.
- **Operations.** Someone must record each day's pool earnings and pay withdrawals.

## Setup

1. **Fresh database.** Live mode refuses to start (app and worker) when the database contains
   simulation data (demo credits, demo deposits/withdrawals, rewards not backed by recorded pool
   earnings). Simulation balances must never become “real” money.
   ```bash
   createdb cloud_mining_live
   DATABASE_URL=…/cloud_mining_live npx prisma migrate deploy
   PLATFORM_MODE=live DATABASE_URL=…/cloud_mining_live npx prisma db seed   # live plan texts + FAQ, no demo announcement
   ```
2. **Environment** (`.env`):
   ```
   PLATFORM_MODE=live
   NOWPAYMENTS_API_KEY=…        # NOWPayments dashboard → API keys
   NOWPAYMENTS_IPN_SECRET=…     # NOWPayments dashboard → IPN secret key
   NOWPAYMENTS_PRICE_CURRENCY=usd
   ANTPOOL_API_KEY=… ANTPOOL_API_SECRET=… ANTPOOL_USER_ID=…   # optional, read-only key
   ```
   In NOWPayments set the IPN callback URL to `https://<your-domain>/api/payments/nowpayments`.
   `APP_URL` must be your public HTTPS URL (it is used for the invoice callback and return URLs).
3. **Admin → Farm & rewards**
   - *Farm capacity (TH/s)*: the hashrate you are willing to sell — at most what Antpool reports.
   - *Maintenance fee (%)*: deducted from each day's recorded earnings before the coverage check
     (electricity, hosting…). Set 0 if electricity is free.
   - *Antpool*: “Test the connection” checks the read-only key and shows Antpool's raw answer.
4. **Plans** (Admin → Hashrate contracts): price, hashrate, duration and the **fixed daily payout
   per TH/s**. Total payout = hashrate × rate × days. Changes apply to new contracts only.
   Untick *Open for sale* to keep a plan visible but marked unavailable (the default seed does this for Elite).
5. **Record at least one farm day** before opening sales: with no recorded day nothing is sold.

## Daily operation

1. After 00:00 UTC, open your Antpool dashboard and read, for the closed day: the farm's earnings
   (BTC) and the average hashrate. Pick a BTC/USDT rate (e.g. that day's close on your exchange).
2. Admin → Farm & rewards → *Record a day of pool earnings* → **Record and distribute**.
   ```
   farm net       = BTC × rate × (1 − fee%)
   farm per TH/s  = farm net ÷ max(pool hashrate, hashrate entitled to that day)   (coverage check)
   payout         = contract hashrate × contract fixed rate   (rounded down to 8 decimals)
   ```
   Each (contract, day) is paid once. Compare *Net USDT* with *Paid* in the history table: when the
   paid total is above the farm's net for many days, the fixed rates are too high.
   A day can be deleted (to fix a typo) only while nothing was paid from it.
3. Days are paid in order: a contract waits at the first day without a record. A day with no
   earnings (outage) should be recorded as `0` BTC so contracts move on.
4. *Hold payouts* only delays payments; in live mode no day is skipped.

## Deposits — USDT on BNB Smart Chain (BEP20)

Two methods, shown side by side on the deposit page (each only when configured).

### Direct transfer of any amount to your own address

The customer is **not** asked for an amount: he sends what he wants and is credited with exactly
what arrives.

1. The customer clicks *Show the deposit address*: a PENDING deposit (amount 0 = not known yet) is
   opened and the page shows your address (+ QR) and the network. One open deposit per customer.
2. He sends any amount of USDT (BEP20), then enters the **transaction ID (TxID)**: the `0x…` hash, or —
   with Binance verification — the ID Binance shows for a Binance-to-Binance transfer.
3. The server finds that transfer and credits **the amount received** (8 decimals kept, dust beyond is
   not credited) only if: USDT, network BNB Smart Chain, sent to **your** address, successful/final,
   and sent **after the customer opened a deposit** (or one he opened up to 72 h before — so two
   transfers after one "open" both work). One TxID, one Binance deposit (`externalRef`) and one
   blockchain hash (`txHash`) can each back only one deposit; the row is locked and the ledger key
   `deposit:<id>` is unique.
4. A wrong recipient, token or network, a failed or older transaction is refused and the TxID released so
   the customer can enter the right one. A TxID not found yet is re-checked by the worker every minute.
5. An opened deposit accepts a TxID for 72 h; if none was entered it is simply removed (nothing was
   claimed, no money involved). A TxID never found is rejected after a further 72 h. When the exchange or
   the chain cannot be read, nothing is expired in that round.

Verification source, in this order:
- **Binance** (`BINANCE_API_KEY` + `BINANCE_API_SECRET`, below): the TxID is looked up in your account's
  USDT deposit history — works for blockchain hashes and Binance internal transfers.
- **On-chain** (`BSC_RPC_URL`, used when no Binance key is set): `src/server/integrations/bsc.ts` reads
  the transaction with standard JSON-RPC (`eth_getTransactionReceipt`, `eth_getBlockByNumber`): status
  success · `Transfer` events of the USDT contract (`BSC_USDT_CONTRACT`, default
  `0x55d398326f99059fF775485246999027B3197955`, verified on-chain: `decimals() = 18`) to your address ·
  block **finalized**. Only `0x…` hashes can be checked this way. Use an RPC that returns `null` for
  unknown hashes (e.g. `https://bsc-dataseed.bnbchain.org`).

**Risk of an open amount, and how it is limited.** With a fixed address and no imposed amount, a deposit
is identified only by its TxID. Blockchain hashes are public (BscScan): someone watching your address
could try to enter another customer's hash before him. The platform limits this — a TxID is accepted
only for a transfer sent after the claimant opened a deposit, never twice, and every withdrawal is
reviewed and paid by you — but it cannot rule it out completely. Binance internal-transfer IDs are not
public. If a customer reports "already credited" for his own transfer, compare the sender address shown
in Binance with the account that claimed it before approving withdrawals.

### Receiving on your own Binance account (`BINANCE_API_KEY`, `BINANCE_API_SECRET`)

1. In Binance: **Wallet → Deposit → USDT → network BSC (BNB Smart Chain, BEP20)** and copy the address.
   Put it in `BSC_DEPOSIT_ADDRESS`. Customers send to it like to any BEP20 address.
2. Create an API key (**API Management**) with the **reading permission only** — no spot/margin/futures
   trading, no withdrawals, no transfers — and restrict it to your server's IP address. Put it in
   `BINANCE_API_KEY` / `BINANCE_API_SECRET` (server environment only; they never reach the browser).
3. Run `npm run binance:check` (in Docker: `docker compose exec worker npm run binance:check`). It reads
   the last 30 days of USDT deposits and lists the network codes and addresses found, so you can
   confirm `BINANCE_DEPOSIT_NETWORK` (default `BSC`) and `BSC_DEPOSIT_ADDRESS`. Send yourself a small
   test transfer first if the history is empty.

The deposit history is read with `GET /sapi/v1/capital/deposit/hisrec` (signed HMAC-SHA256, read-only).
A deposit is credited only when Binance reports it `status = 1` (success) and `travelRuleStatus = 0`;
while it is still arriving the customer sees "confirming".

What to know before relying on a personal Binance account:
- Binance must be reachable from your server. From some locations `api.binance.com` answers
  **HTTP 451** ("restricted location") — check with `npm run binance:check` on the real server.
- Receiving many payments from third parties on a personal account can trigger Binance compliance
  reviews (source-of-funds questions, deposit holds, account restrictions). Read Binance's terms for
  your country; a business account is the safer choice for a commercial service.
- Customers must use **Withdraw → USDT → BSC (BEP20)** to the address. Binance Pay / "send to Binance ID"
  goes to the Funding wallet and is not a deposit: it does not appear in deposit history and is not detected.
- Deposits Binance holds for the travel rule (`travelRuleStatus = 1`) are credited only once released.

### Through NOWPayments (`NOWPAYMENTS_PAY_CURRENCY=usdtbsc`)


- The customer enters an amount → a `PENDING` deposit is created → `POST /v1/invoice`
  (`order_id` = deposit id, `pay_currency` = `usdtbsc`, i.e. USDT BEP20 — listed as *USDTBSC* on
  nowpayments.io/supported-coins; `any` lets the customer choose) → the customer pays on NOWPayments' page.
- `/api/payments/nowpayments` verifies `x-nowpayments-sig` (HMAC-SHA512 of the key-sorted JSON with
  the IPN secret) before reading anything, then:
  - `finished` + same amount and currency → balance credited once (row lock + unique ledger key);
  - `failed` / `expired` / `refunded` / `cancelled` → deposit rejected;
  - `partially_paid` → stays pending, note + system log for an operator;
  - a mismatch or a payment for a rejected deposit is logged as an ERROR and never credited.
- Implementation verified against NOWPayments' official open-source SDK/client code
  (`NowPaymentsIO/nowpayments-api-js`, `NowPaymentsIO/nowpayments-sdk-nodejs`). Test it with a
  small real payment before opening to customers.

## Withdrawals

The amount is held as soon as the customer asks. An operator approves it, **pays it himself**, then
clicks *Mark as paid* entering the transfer reference (mandatory). One reference completes one
withdrawal (unique column). The platform never holds keys and never sends money.

- **USDT (BEP20)** to the customer's address (format-checked `0x…`). Send it from your Binance
  account (Withdraw → USDT → BSC) and enter the Binance **withdrawal ID** or the **transaction hash**.
  When `BINANCE_API_KEY`/`BINANCE_API_SECRET` are set (the same **read-only** key as for deposits),
  the reference is looked up in your withdraw history (`GET /sapi/v1/capital/withdraw/history`) and
  the withdrawal is completed only if it is a USDT withdrawal on `BINANCE_DEPOSIT_NETWORK` (BSC), to the
  customer's address, with status *Completed* (6) and amount + fee ≥ the requested amount. The stored
  reference is the blockchain hash (or `binance:<id>` for an internal transfer), so the same payout cannot
  be reused under its other name. Without a key, the reference is recorded as entered.
- **BaridiMob** (Algérie Poste, `baridimob.withdrawalsEnabled`): the customer enters his RIP (20 digits;
  only the format is checked) and name; the DZD amount is fixed **at request time** (USD × `baridimob.dzdPerUsd`,
  default 250, rounded down) and shown to the customer and to the admin (*To pay*). Transfer it with your
  BaridiMob app, then record the transfer reference. There is no verified BaridiMob API: this check is manual.
  Deposits are **USDT only**; BaridiMob is a withdrawal method.

## Antpool API — status

Antpool's official API guide is rendered client-side and could not be read when this was written.
The request signature used for the connection test (`HMAC-SHA256(secret, userId + key + nonce)`,
upper-case hex, form POST to `https://antpool.com/api/<endpoint>.htm`) is the one shared by two
independent open-source clients. The response field names for daily earnings are **not verified**,
so earnings are not imported automatically: the connection test only displays the raw response.
Once you have a key, the raw `account`/`hashrate` answers make it possible to add a verified,
automatic import (`src/server/integrations/antpool.ts`).

## Tests

`tests/integration/live-mode.test.ts` and `tests/unit/live-integrations.test.ts` cover: no starter
credit, capacity cap under concurrency, waiting for recorded earnings, fixed-rate payouts, the
coverage gate on sales, idempotent distribution, gateway invoice creation (mocked HTTP),
signature verification, idempotent and concurrent notifications, amount mismatch, failed payments,
address validation, mandatory payout reference, and the fresh-database guard.
`tests/integration/baridimob-payouts.test.ts` covers BaridiMob withdrawals (RIP / name, DZD fixed at
request time, one reference per payout) and USDT payouts checked against a mocked Binance withdraw history.
