# Testing

| Suite | Tool | Command | Count |
|---|---|---|---|
| Static checks | TypeScript, ESLint | `npm run typecheck && npm run lint` | — |
| Unit | Vitest | `npm test` | 4 files |
| Integration (real PostgreSQL) | Vitest | `npm test` | 10 files — 135 tests in total with the unit files |
| End-to-end + responsive | Playwright (Chromium, desktop 1366×900 + Pixel 7) | `npm run test:e2e` | 26 scenarios × 2 viewports |

## 1. Vitest (unit + integration)

The integration tests run the real services against a **dedicated PostgreSQL database**. The suite
migrates it (`prisma migrate deploy`) and truncates every table between tests.

```bash
createdb cloud_mining_test
export TEST_DATABASE_URL="postgresql://user:pass@localhost:5432/cloud_mining_test?schema=public"  # or put it in .env
npm test
```

Safety: the suite refuses to start unless the database name contains `test`.

### Coverage map

| Requirement | Tests |
|---|---|
| Registration | `tests/integration/auth.test.ts` — user + profile + wallet + starter credit, Argon2id hash, duplicate e-mails (case-insensitive), weak passwords, terms, registration closed |
| Authentication | login / opaque sessions, generic errors, lock-out, per-e-mail rate limit, revoked & suspended sessions, e-mail verification token single use (and redacted in the outbox), password reset, password change, TOTP 2FA with replay protection and backup codes, disabling 2FA |
| Authorization | `tests/unit/dates-rbac.test.ts` (permission matrix), `tests/integration/admin.test.ts` (suspension, self-protection, role changes, ticket ownership / IDOR) |
| Wallet creation | `wallet.test.ts` — one empty demo wallet per user |
| Demo deposits | auto-confirmation, ledger entry, duplicate submission with the same idempotency key (concurrent), method / min / max / daily limits, manual review pending → confirmed once / rejected |
| Demo withdrawals | hold → complete (simulation only), refund on rejection, insufficient balance, double spending under concurrency |
| Reward calculations | `tests/unit/money.test.ts` (exact decimals, rounding down to 8 dp, 90-day accumulation), `simulation.test.ts` (closed UTC days, catch-up, multiplier) |
| Duplicate reward prevention | re-runs and **concurrent** engine runs credit each (contract, day) once |
| Ledger consistency | before/after chaining, Σ ledger = wallet balances, negative balances refused by service and DB constraint |
| Admin permissions | settings validation + audit before/after, suspension, role changes, CMS, plan slugs, statistics |
| Welcome hashrate | `welcome-bonus.test.ts` — one free contract per new account, no balance movement, switchable, never listed or sold (even if an admin edits it), excluded from the plan limit, small daily rewards credited once |
| Live mode | `live-mode.test.ts`, `unit/live-integrations.test.ts` — no starter credit, capacity cap (also concurrent), rewards only from recorded pool earnings and never above the day's net, gateway invoice (mocked HTTP), IPN signature (official SDK format), idempotent/concurrent notifications, amount mismatch, failed payments, payout address + mandatory transfer reference, fresh-database guard |
| Direct BEP20 deposits (on-chain) | `direct-deposits.test.ts` — deposits opened without an amount (idempotent, one open per customer), the amount received is credited (8 decimals), finalized-only, exactly once under concurrency, one hash per deposit, refused failed / foreign-recipient / foreign-token / older transfers with the hash released, two transfers after one "open", unused deposits removed and unknown hashes expired, gateway invoice locked to `usdtbsc` (mocked JSON-RPC and HTTP) |
| Binance-verified deposits | `binance-deposits.test.ts` — HMAC signature = the official documentation example, paging and the 90-day window, internal-transfer IDs and blockchain hashes looked up in the deposit history and credited with the amount received, once even with the worker and a manual check at the same time, never for a second customer, other networks / addresses / rejected / older transfers refused, still-arriving and travel-rule deposits not credited, credited by the worker when it appears later, nothing expired while Binance is unreachable (mocked signed HTTP) |
| BaridiMob and payouts | `baridimob-payouts.test.ts` — USD→DZD rounded down; BaridiMob withdrawals: RIP / name validation, DZD fixed at request time, can be switched off, no Binance lookup, one reference per payout; USDT (BEP20) payouts checked in a mocked, signed Binance withdraw history: not found, wrong address / network, not completed and too-low amounts refused, ID and hash cannot both be used |
| Simulation control | global pause/resume (paused days skipped, contract extended), per-contract pause, plan edits not affecting existing contracts, run history |

## 2. Playwright (end-to-end, responsive)

The E2E suite drives a running instance of the application in Chromium with two projects:
**desktop** (1366×900) and **mobile** (Pixel 7 emulation). Every test fails on browser console
errors (CSP violations, hydration errors, uncaught exceptions).

```bash
# against the dev server (started automatically if nothing listens on :3000)
npm run test:e2e

# against a production build or a Docker deployment
E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e

# one project / one file
npx playwright test --trace off --project=mobile e2e/public.spec.ts
```

Requirements:

- `DATABASE_URL` (from `.env`, or `E2E_DATABASE_URL`) must point to the **same database as the server
  under test**. The helpers use it only to issue an e-mail verification token (links are redacted in
  the outbox by design) and to clear the local per-IP rate-limit counters between runs.
  **Never run the E2E suite against a production database.**
- Admin scenarios log in with `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` (default: `ADMIN_EMAIL` /
  `ADMIN_PASSWORD`). They are skipped when no credentials are set or when the account has 2FA.
- Chromium must be installed (`npx playwright install chromium` on a fresh machine).

| File | Scenarios |
|---|---|
| `e2e/public.spec.ts` | all 10 public pages: HTTP 200, permanent demo banner, no horizontal overflow; the five plans with their prices, labelled *SIMULATION ONLY*; welcome hashrate advertised; Arabic switches the document to RTL (and French back to LTR); mobile menu opens and closes on navigation; anonymous access to `/dashboard` and `/admin` redirects to login; 404 page; security headers (CSP nonce, frame-ancestors, nosniff); health endpoint; cron endpoint refuses unauthenticated calls |
| `e2e/user-journey.spec.ts` | register → dashboard (demo credit, verify banner, 4 charts) → deposit blocked until verified → verify → demo deposit with the *“This is a simulated transaction…”* receipt → activate the $20 Mini plan → withdrawal Pending → ledger entries → `/admin` forbidden → logout; password mismatch; wrong password |
| `e2e/admin.spec.ts` | all 14 admin pages render without overflow + ledger consistency; deposit review (auto-confirm off → pending → admin confirms → user balance updated) and withdrawal review (approve → complete → *Completed (simulation only)*); engine run / pause / resume with audit and system logs; suspension revokes sessions and blocks login |

The admin review scenario temporarily switches `deposits.autoConfirm` off and restores it (also on
failure).

## 3. Continuous integration (example)

```yaml
# .github/workflows/ci.yml (example)
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env: { POSTGRES_USER: ci, POSTGRES_PASSWORD: ci, POSTGRES_DB: cloud_mining_test }
        ports: ["5432:5432"]
        options: --health-cmd pg_isready --health-interval 5s --health-retries 20
    env:
      TEST_DATABASE_URL: postgresql://ci:ci@localhost:5432/cloud_mining_test?schema=public
      DATABASE_URL: postgresql://ci:ci@localhost:5432/cloud_mining_test?schema=public
      APP_SECRET: ci-only-secret-ci-only-secret-ci-only-secret-0000
      ADMIN_EMAIL: admin@example.com
      ADMIN_PASSWORD: Ci-Admin-Password-2026
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run typecheck && npm run lint
      - run: npm test
      - run: npx prisma migrate deploy && npx prisma db seed && npm run build
      - run: npx playwright install --with-deps chromium
      - run: |
          cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
          PORT=3000 node .next/standalone/server.js &
          for i in $(seq 1 60); do curl -fsS http://127.0.0.1:3000/api/health && break; sleep 1; done
          E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e
```

(The Vitest suite truncates its database, so in this example the E2E steps re-migrate and seed
after it has finished.)
