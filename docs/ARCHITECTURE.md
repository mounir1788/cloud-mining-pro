# Cloud Mining Pro — Architecture & Design

> **DEMO PLATFORM** — All balances, deposits, mining rewards and transactions are
> simulated. No real cryptocurrency is generated or transferred.

It describes the architecture, the database design, the development roadmap and the
security risk analysis. Operations: [DEPLOYMENT.md](DEPLOYMENT.md) · controls: [SECURITY.md](SECURITY.md) ·
tests: [TESTING.md](TESTING.md).

---

## 1. Analysis

Cloud Mining Pro is an **educational simulation** of a cloud-mining platform. The
product must feel like a premium exchange/mining dashboard while making it
impossible to confuse the simulated figures with real money:

| Concern | Decision |
|---|---|
| Real money | No payment gateway, no blockchain node, no wallet address generation, no transaction hashes. Every money-like figure carries a `DEMO` / `SIMULATED` label. |
| Demo notice | A permanent banner rendered by the root layout. It is **hard-coded** (not editable from the admin content manager) so it cannot be removed by configuration. |
| Money precision | PostgreSQL `NUMERIC(20,8)` + `decimal.js` (`Prisma.Decimal`). Floats are never used for amounts. |
| Balance truth | Balances live only in the database and only change through the ledger service inside a DB transaction with a row lock. The frontend never computes balances. |
| Rewards | Computed by a backend engine (separate worker process + protected cron endpoint), not by browser timers. Idempotent per `(user plan, UTC date)`. |
| Languages | English, Arabic (RTL), French. Locale stored in a cookie; `<html lang dir>` set server-side. |

## 2. Architecture

```
                ┌──────────────────────────────────────────────┐
 Browser ──────▶│ Next.js 16 (App Router, Node runtime)         │
  (RSC + small  │  proxy.ts  → CSP nonce, security headers,     │
   client       │              optimistic auth redirect          │
   islands)     │  app/      → Server Components (pages)         │
                │  actions/  → Server Actions (mutations, CSRF   │
                │              origin check by Next.js)          │
                │  api/      → /api/health, /api/cron/simulation │
                │  server/   → Data-access + domain services     │
                └───────────────┬──────────────────────────────┘
                                │ Prisma 7 (driver adapter pg)
                ┌───────────────▼──────────────┐
                │ PostgreSQL 16 / 17            │
                └───────────────▲──────────────┘
                                │
                ┌───────────────┴──────────────┐
                │ worker/ (Node process)        │  every N seconds (UTC):
                │ simulation scheduler          │  runSimulation()
                └──────────────────────────────┘
```

### Layers

1. **`src/server/services/*`** — the domain layer. Pure TypeScript functions that
   receive validated input, open DB transactions, enforce business rules and write
   audit logs. They never import `next/*`, so they are unit/integration-testable
   with Vitest and reusable by the worker.
2. **`src/server/auth/*`** — password hashing (Argon2id), opaque DB-backed
   sessions, TOTP (RFC 6238), token generation, authorization guards.
3. **`src/server/actions/*`** — Server Actions. Each action: authenticate →
   authorize → rate-limit → validate (Zod) → call a service → revalidate.
4. **`src/app/*`** — UI. Server Components read data through services; client
   components are used only for interactivity (forms, charts, menus, live
   accrual counter).
5. **`worker/index.ts`** — long-running scheduler that calls the same simulation
   service. `/api/cron/simulation` (Bearer `CRON_SECRET`) is an alternative
   trigger for platforms with external cron.

### Request lifecycle

1. `src/proxy.ts` creates a CSP nonce, sets security headers and redirects anonymous
   visitors away from `/dashboard` and `/admin` (optimistic check on the cookie only).
2. The page (Server Component) calls `requireUser()` / `requirePermission()` which
   validate the session in the database, enforce 2FA completion and the RBAC matrix.
3. Mutations are Server Actions: `run()` wraps validation → authorization → service call
   and returns a typed `ActionResult` (translated error codes, field errors).
4. Services run inside Prisma transactions; money moves only through the ledger service.
5. `src/instrumentation.ts` validates the environment at boot and records unhandled
   server errors in `system_logs`.

### Runtime processes

| Process | Entry point | Scaling |
|---|---|---|
| Web app | `.next/standalone/server.js` (Docker `runner` target) | stateless, any number of replicas |
| Simulation worker | `worker/index.ts` (Docker `tools` target) | one is enough; more are safe (idempotent engine) |
| Migrations + seed | `prisma migrate deploy && prisma db seed` (Compose `migrate`) | one-shot before app/worker |
| Backups | `scripts/backup-loop.sh` (Compose `backup`) | one |

### Technology versions (pinned)

| Package | Version | Why |
|---|---|---|
| Node.js | 22 LTS | Runtime |
| Next.js | 16.5.0 | App Router, Server Actions, `proxy.ts` |
| React | 19.3.1 | |
| TypeScript | 5.x | |
| Tailwind CSS | 4.3.x | CSS-first theme (`@theme`) |
| shadcn/ui pattern | radix-ui 1.8.2 + cva 0.7.1 + tailwind-merge 3.7 | components are vendored in `src/components/ui` |
| Recharts | 3.11.3 | charts |
| Prisma ORM | 7.10.1 (`prisma-client` generator + `@prisma/adapter-pg`) | latest **stable** (the npm `latest` tag currently points to an 8.0 RC, deliberately avoided) |
| PostgreSQL | 16 or 17 (Docker image `postgres:17-alpine`) | |
| Zod | 4.6.7 | validation |
| @node-rs/argon2 | 2.2.2 | Argon2id hashing (prebuilt binaries) |
| Nodemailer | 10.6.3 | SMTP e-mail |
| Vitest | 5.1.2 | unit/integration tests |
| Playwright | 1.63.0 | E2E + responsive tests |

`cacheComponents` is **disabled**: every page of this platform is per-user and
the locale cookie drives `<html dir>`, so the classic dynamic rendering model is
simpler and safer.

## 3. Database design

All tables use `@@map` to snake_case names. Money columns are `NUMERIC(20,8)`.

| Table | Purpose | Key constraints |
|---|---|---|
| `roles` | `USER`, `SUPPORT`, `ADMIN` | `name` unique |
| `users` | credentials, status, 2FA, lockout | `email` unique (lower-cased) |
| `user_profiles` | name, country, preferred locale | PK = `userId` |
| `sessions` | opaque sessions (SHA-256 of token stored) | index `userId` |
| `verification_tokens` | e-mail verification / password reset | `tokenHash` unique, single use, expiry |
| `mining_plans` | configurable plan catalogue | `slug` unique |
| `user_mining_plans` | activated plan contracts (snapshot of plan terms) | `(userId, idempotencyKey)` unique, index `(status,nextRewardDate)` |
| `virtual_wallets` | one demo USDT wallet per user, cached balances | `userId` unique, CHECK balances ≥ 0 |
| `ledger_entries` | **append-only** journal of every balance movement | `txId` unique, `idempotencyKey` unique |
| `demo_deposits` | demo deposit requests | `(userId, idempotencyKey)` unique |
| `demo_withdrawals` | demo withdrawal requests | `(userId, idempotencyKey)` unique |
| `simulated_rewards` | one row per plan per UTC day | `(userMiningPlanId, rewardDate)` unique, `ledgerEntryId` unique |
| `balance_snapshots` | daily balance history for charts | `(userId, snapshotDate)` unique |
| `notifications` | in-app notifications (i18n key + params) | |
| `support_tickets`, `support_messages` | help desk | |
| `contact_messages` | public contact form | |
| `audit_logs` | who changed what (before/after JSON) | indexes on entity + date |
| `system_logs` | engine/system events | |
| `simulation_runs` | every engine execution and its result | |
| `platform_settings` | key/value JSON settings | PK = `key` |
| `faqs`, `content_blocks`, `announcements` | CMS | `content_blocks (key, locale)` unique |
| `email_outbox` | every e-mail generated (sent or logged) | |
| `rate_limits` | fixed-window counters shared by all instances | PK = `key` |

### Ledger model

* `ledger_entries.amount` = signed change of **available** balance.
* `ledger_entries.lockedDelta` = signed change of **locked** balance (pending withdrawals).
* Every entry stores `balanceBefore`, `balanceAfter`, `lockedAfter`.
* Invariants (verified by tests and by the admin "ledger check"):
  * `wallet.availableBalance = Σ ledger.amount`
  * `wallet.lockedBalance = Σ ledger.lockedDelta`
  * `balanceAfter(n) = balanceBefore(n) + amount(n)` and `balanceBefore(n) = balanceAfter(n-1)`
* Writes happen in one DB transaction: `SELECT … FOR UPDATE` on the wallet row,
  compute with `Decimal`, reject negative balances, insert entry, update wallet.

| Entry type | available | locked |
|---|---|---|
| `DEMO_CREDIT` (sign-up starter credit) | + | 0 |
| `DEPOSIT` | + | 0 |
| `WITHDRAWAL_HOLD` | − | + |
| `WITHDRAWAL_REFUND` (rejected) | + | − |
| `WITHDRAWAL_COMPLETE` | 0 | − |
| `PLAN_PURCHASE` | − | 0 |
| `REWARD` | + | 0 |
| `ADMIN_ADJUSTMENT` | ± | 0 |

Transaction IDs are internal references such as `SIM-DEP-20261205-K7Q2M9XA`
(never formatted like blockchain hashes).

### Simulation engine

* A plan contract stores a snapshot of `hashrateTh`, `durationDays`,
  `dailyRewardPerTh`, `priceUsdt` at activation; later catalogue edits only affect new activations.
* `nextRewardDate` starts at the activation UTC date. The reward for UTC day *D*
  is credited after *D* has closed (≥ 00:00 UTC of *D+1*).
* Daily reward = `hashrateTh × dailyRewardPerTh × simulation.rewardMultiplier`,
  rounded **down** to 8 decimals.
* Idempotency: each reward runs in its own transaction that locks the contract
  row (`FOR UPDATE`), re-checks `nextRewardDate`, and inserts a reward protected by
  `UNIQUE(userMiningPlanId, rewardDate)` and a ledger entry with
  `idempotencyKey = reward:<planId>:<date>`. Running the engine twice, or two
  workers concurrently, cannot double-credit.
* Catch-up: if the worker was down, the next run credits every missed closed day.
* Pause/resume (global or per contract): pending closed days are processed
  first, then rewards stop. On resume `nextRewardDate = max(nextRewardDate, today)`:
  paused days are skipped and the contract end date is extended, so each
  contract always yields exactly `durationDays` simulated rewards.
* Each run writes `simulation_runs` + `system_logs`, and upserts today's
  `balance_snapshots`.

## 4. Development roadmap

| Stage | Content | Exit criteria |
|---|---|---|
| 0 | Analysis, architecture, DB design, security review | this document |
| 1 | Prisma schema, migrations, seed (roles, plans, settings, FAQ, content) | `prisma migrate deploy` + seed succeed |
| 2 | Services: auth, sessions, TOTP, rate limit, ledger, deposits, withdrawals, plans, simulation, admin, CMS, audit, e-mail outbox | type-check passes |
| 3 | Vitest integration suite on a real PostgreSQL test DB | all green |
| 4 | Design system, i18n (EN/AR/FR + RTL), public website (10 pages) | build passes |
| 5 | Auth pages, user dashboard (wallet, deposit, withdraw, plans, rewards, history, support, settings, 2FA) | manual + E2E flow |
| 6 | Admin panel | E2E admin flow |
| 7 | Worker, Docker, backups, Playwright responsive tests, docs | `docker compose` config, all tests green |

All stages are complete: 135 Vitest tests and 26 Playwright scenarios (desktop + mobile) pass.

**Welcome hashrate.** Registration grants one free contract from the hidden catalogue plan
`welcome-bonus` (idempotency key `welcome-bonus`, price 0, no ledger entry). The plan is never
listed or purchasable, keeps its slug, and does not count towards `plans.maxActivePerUser`.

## 5. Security risk analysis

| Risk | Mitigation |
|---|---|
| Misrepresentation as a real investment | Hard-coded demo banner, "SIMULATED" labels on every figure, no payment or blockchain integration, Terms explicitly state no real value, default plan parameters are illustrative. |
| Credential stuffing / brute force | Argon2id, DB-backed rate limiting per IP + per e-mail, temporary account lockout after repeated failures, generic error messages. |
| Session theft | Opaque 256-bit token, only SHA-256 stored, `HttpOnly`, `SameSite=Lax`, `Secure` in production, server-side revocation, session list with "revoke". |
| CSRF | Server Actions are POST-only and Next.js checks `Origin` vs `Host`; cookies are `SameSite=Lax`; the cron endpoint uses a Bearer secret, not cookies. |
| XSS | React escaping everywhere, no `dangerouslySetInnerHTML` for user/CMS content, strict CSP with per-request nonce (`proxy.ts`). |
| SQL injection | Prisma parameterized queries; raw SQL only via tagged templates (`$queryRaw\`\``). |
| Broken access control / IDOR | Every service call takes the authenticated `userId` and filters by it; every page and admin action calls `requirePermission` server-side (layouts are not trusted alone). |
| Double spending / race conditions | Row locks (`FOR UPDATE`), conditional status transitions, unique idempotency keys, `CHECK` constraints on balances. |
| Duplicate rewards | Unique `(plan, date)`, unique ledger idempotency key, row lock + re-check. |
| 2FA bypass | 2FA-pending sessions are not authenticated; TOTP secrets encrypted at rest (AES-256-GCM); single-use hashed backup codes; rate-limited verification. |
| Account enumeration | Same response for "forgot password" whether the e-mail exists or not. |
| Secrets exposure | Secrets only in server env vars (`APP_SECRET`, `CRON_SECRET`, SMTP); no `NEXT_PUBLIC_` secrets; env validated at start-up. |
| Clickjacking / sniffing | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`. |
| Admin compromise | Optional mandatory 2FA for admins (`security.adminRequire2fa`), full audit trail with before/after values. |
| Data loss | `scripts/backup-db.sh` / `restore-db.sh`, backup service in Docker Compose. |
