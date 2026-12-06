# Cloud Mining Pro — Bitcoin hashrate-contract platform

Cloud Mining Pro runs in one of two modes, chosen with `PLATFORM_MODE`:

- **`live` (deployment default)** — the platform is connected to **your own mining farm**: each
  contract pays a **fixed USDT amount per TH/s per day**, credited for every day whose farm result is
  recorded (from Antpool); sales are capped by the farm's real capacity and open only while the
  farm's actual recent earnings cover the fixed rate; deposits are **USDT (BEP20)** — through the
  **NOWPayments** gateway (credited only on a signed notification) or by direct transfer to your own
  BSC address or Binance account — any amount, credited with exactly what arrives once the transaction ID is verified (Binance deposit history or on-chain) — and withdrawals are paid by an operator who
  records the real transfer reference. No demo label anywhere. See
  **[docs/LIVE_MODE.md](docs/LIVE_MODE.md)** and **[docs/PRICING.md](docs/PRICING.md)** — including
  the legal checks to do before accepting customer funds.
- **`simulation`** — a test-only demo (virtual wallet, formula rewards, permanent DEMO banner),
  used by the automated tests. No payment gateway is called and no money moves.

The platform never generates wallet addresses or transaction hashes and never holds private keys.

📖 Arabic guide: [docs/GUIDE.ar.md](docs/GUIDE.ar.md)

---

## Contents

- [Features](#features)
- [Technology stack](#technology-stack)
- [Quick start with Docker](#quick-start-with-docker-recommended)
- [Local development](#local-development)
- [Database migrations & seed](#database-migrations--seed)
- [Administrator setup](#administrator-setup)
- [Simulation engine](#simulation-engine)
- [Testing](#testing)
- [npm scripts](#npm-scripts)
- [Project structure](#project-structure)
- [Known limitations / what needs configuration](#known-limitations--what-needs-configuration)
- [Further documentation](#further-documentation)

## Features

**Public website (EN / AR (RTL) / FR):** Home, About, How the simulation works, Mining plans,
FAQ, Contact, Login, Register, Terms, Privacy — with the permanent demo banner on every page.

**Accounts & security:** registration with e-mail verification, login / logout, Argon2id
password hashing, password reset, DB-backed sessions (list & revoke), profile, password change,
TOTP two-factor authentication with backup codes, rate limiting, account lock-out, audit log.

**User dashboard:** total / available / rewards / deposits / withdrawals balance cards,
mining overview with live (server-anchored) accrual, four charts (balance, rewards, activity,
transactions) with table views, quick actions, notifications, support tickets.

**Demo wallet:** one virtual USDT wallet per user, exact `NUMERIC(20,8)` + `decimal.js`
arithmetic, append-only ledger with before/after balances, idempotency keys and internal
transaction IDs (`SIM-DEP-20261205-K7Q2M9XA`, never blockchain-like hashes).

**Demo deposits & withdrawals:** demo payment methods only; every receipt states
*“This is a simulated transaction. No USDT has been transferred.”* Deposits can be
auto-confirmed or require admin review (setting `deposits.autoConfirm`); withdrawals go through
**Pending → Approved → Completed (simulation only)** or **Rejected**.

**Welcome hashrate:** every new account automatically receives a small free simulated contract
(default 1.37 TH/s for 70 days, plan `welcome-bonus`) — never sold, editable in *Admin → Plans*,
switchable with the setting `plans.welcomeBonusEnabled`.

**Mining plans (virtual prices):** Mini $20 (24.32 TH/s, 47 days), Basic $45 (54.29 TH/s, 50 days),
Standard $105 (143.97 TH/s, 43 days), Pro $500 (854.71 TH/s, 39 days), Elite $1,100 (2,261.91 TH/s, 32 days) —
hashrates sized for an expected total payout of 24 / 57 / 130 / 700 / 1,520 USDT at an assumed
0.021 USDT per TH/s per day after electricity (see `docs/PRICING.md`) —
fully editable by admins, each marked
*“SIMULATION ONLY — No real mining equipment or cryptocurrency returns are involved.”*

**Simulation engine:** backend-only, UTC-based, idempotent (a reward can never be paid twice),
catches up missed days, global and per-contract pause/resume, configurable reward multiplier,
full run history. Runs in a dedicated worker process and/or through a protected cron endpoint.

**Admin panel:** KPIs and charts, ledger consistency check, user management (suspend,
roles, verify e-mail, demo balance adjustments), deposit and withdrawal review, plan editor,
simulation controls, platform settings, audit & system logs, FAQ / content / announcement
managers, support desk, e-mail outbox.

## Technology stack

| Layer | Choice (pinned versions in `package.json`) |
|---|---|
| Runtime | Node.js 22 LTS |
| Framework | Next.js 16.5 (App Router, Server Actions, `proxy.ts`), React 19.3, TypeScript 5 |
| UI | Tailwind CSS 4.3, shadcn/ui pattern (Radix UI + CVA, vendored in `src/components/ui`), lucide icons, Recharts 3 |
| Data | PostgreSQL 16 / 17, Prisma ORM 7.10 (`@prisma/adapter-pg`) |
| Validation | Zod 4 |
| Security | `@node-rs/argon2` (Argon2id), AES-256-GCM for TOTP secrets, CSP with per-request nonce |
| E-mail | Nodemailer (SMTP) — optional, see below |
| Tests | Vitest 5 (unit + integration on a real PostgreSQL), Playwright 1.63 (E2E, desktop + mobile) |
| Ops | Docker multi-stage image, Docker Compose (db, migrate, app, worker, backup) |

Architecture, database design and risk analysis: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start with Docker (recommended)

Requirements: Docker Engine 24+ with the Compose plugin.

```bash
cp .env.example .env
# Edit .env and set at least:
#   POSTGRES_PASSWORD   – database password
#   APP_SECRET          – openssl rand -base64 48
#   ADMIN_EMAIL / ADMIN_PASSWORD – first administrator (≥ 10 chars, letters + digits)
#   APP_URL             – public URL, e.g. https://demo.example.com
docker compose up -d --build
```

Compose starts:

| Service | Role |
|---|---|
| `db` | PostgreSQL 17 (not published on the host) |
| `migrate` | one-shot: `prisma migrate deploy` + seed (roles, plans, settings, FAQ, content, admin) |
| `app` | Next.js standalone server on `APP_PORT` (default 3000), health-checked on `/api/health` |
| `worker` | simulation scheduler (every `SIMULATION_TICK_SECONDS`, UTC) |
| `backup` | `pg_dump` every `BACKUP_INTERVAL_SECONDS` into `./backups`, keeps `BACKUP_RETENTION_DAYS` |

Open `http://localhost:3000`, sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, then **change the
password and enable 2FA** (Dashboard → Settings).

Useful commands:

```bash
docker compose logs -f app worker          # follow logs
docker compose run --rm migrate            # re-run migrations + seed (idempotent)
docker compose run --rm worker npm run simulation:run     # one engine run now
docker compose run --rm worker npm run admin:create -- --email ops@example.com --name "Ops" --prompt
docker compose down                        # stop (data stays in the pgdata volume)
```

Production deployment (TLS reverse proxy, secrets, backups, scaling): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Local development

Requirements: Node.js 22, PostgreSQL 16+.

```bash
npm ci                       # also runs `prisma generate`
cp .env.example .env         # set DATABASE_URL, APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
createdb cloud_mining        # or any database referenced by DATABASE_URL
npm run db:migrate           # apply migrations
npm run db:seed              # seed reference data + first admin
npm run dev                  # http://localhost:3000
npm run worker               # (second terminal) simulation scheduler
```

Without SMTP, e-mails (verification, password reset) are **not delivered**: they are printed in
the server console and stored — with their links redacted — in *Admin → E-mail outbox*. Use the
link from the console, or verify the user from *Admin → Users → user → Mark e-mail as verified*.

## Database migrations & seed

| Command | What it does |
|---|---|
| `npm run db:migrate` | `prisma migrate deploy` — applies pending migrations (production-safe) |
| `npm run db:migrate:dev -- --name <change>` | creates a new migration after editing `prisma/schema.prisma` (development only) |
| `npm run db:seed` | idempotent seed: roles, 5 plans + the welcome plan, settings, FAQ, CMS content, admin from `ADMIN_*` |
| `npm run db:reset` | **drops** the database and re-applies everything (development only) |

Migrations live in `prisma/migrations/` and are applied automatically by the Compose `migrate`
service before the app and worker start.

## Administrator setup

1. Create the first administrator — either set `ADMIN_EMAIL` / `ADMIN_PASSWORD` before seeding,
   or run `npm run admin:create -- --email you@example.com --name "Your Name" --prompt`
   (creates the account or promotes an existing one to `ADMIN`).
2. Sign in, change the password, enable 2FA in *Dashboard → Settings*.
3. Optionally require 2FA for every staff account: *Admin → Settings → `security.adminRequire2fa`*.
4. Review *Admin → Settings* (registration open, e-mail verification required, deposit limits,
   auto-confirmation of demo deposits, withdrawal limits, sign-up demo credit, max active plans).
5. Adjust plans in *Admin → Plans* and the reward multiplier in *Admin → Simulation*.
6. Grant the `SUPPORT` role (support desk only) or `ADMIN` role from *Admin → Users*.

Roles: `USER` (dashboard), `SUPPORT` (support desk), `ADMIN` (everything). Every page and every
Server Action re-checks the permission on the server.

## Simulation engine

- The reward for UTC day *D* is credited once *D* has closed:
  `hashrate × daily rate per TH × reward multiplier`, rounded down to 8 decimals.
- Triggers: the `worker` process (`npm run worker`), the CLI (`npm run simulation:run`), the
  admin button *Run now*, or `POST /api/cron/simulation` with `Authorization: Bearer $CRON_SECRET`.
- Every trigger calls the same idempotent service: a unique `(contract, date)` constraint, a
  unique ledger idempotency key and a row lock make double payment impossible, even with several
  workers running at once.
- Pausing (global or per contract) skips the paused days and extends the contract end date, so a
  contract always yields exactly its number of days.

## Testing

| Suite | Command | Needs |
|---|---|---|
| Type check | `npm run typecheck` | — |
| Lint | `npm run lint` | — |
| Unit + integration (Vitest, 135 tests) | `npm test` | `TEST_DATABASE_URL` → a database whose name contains `test` |
| End-to-end (Playwright, desktop + mobile) | `npm run test:e2e` | a running app + its `DATABASE_URL`; admin tests use `ADMIN_EMAIL` / `ADMIN_PASSWORD` |

Details, coverage map and CI hints: [docs/TESTING.md](docs/TESTING.md).

## npm scripts

| Script | Description |
|---|---|
| `dev` / `build` / `start` | Next.js development server / production build / start |
| `lint` / `typecheck` | ESLint / TypeScript |
| `db:migrate`, `db:migrate:dev`, `db:seed`, `db:reset` | database management |
| `worker` | simulation scheduler loop |
| `simulation:run` | a single engine run (exit code 1 on failure) |
| `admin:create` | create or promote an administrator |
| `test`, `test:watch`, `test:e2e` | test suites |

Shell scripts: `scripts/backup-db.sh`, `scripts/restore-db.sh`, `scripts/backup-loop.sh`
(used by the Compose backup service).

## Project structure

```
prisma/               schema, migrations, seed
src/app/              routes: (site) public pages, (auth) auth pages, dashboard/, admin/, api/
src/components/       ui/ (shadcn-style primitives), dashboard/, admin/, marketing/, shell/, …
src/i18n/             dictionaries (en, ar, fr), formatting, server/client helpers
src/lib/              env validation, db client, money (decimal), ids, dates, errors
src/server/auth/      sessions, password hashing, TOTP, RBAC, request guards
src/server/services/  domain services (ledger, deposits, withdrawals, plans, simulation, admin, cms…)
src/server/actions/   Server Actions (validation → authorization → service)
src/proxy.ts          CSP nonce, security headers, optimistic auth redirects
src/instrumentation.ts env fail-fast + server error logging
worker/               simulation scheduler process
scripts/              CLI tools, backup / restore
tests/                Vitest unit + integration tests
e2e/                  Playwright end-to-end tests
docs/                 architecture, deployment, security, testing, Arabic guide
```

## Known limitations / what needs configuration

- **E-mail delivery requires SMTP** (`SMTP_HOST`, `SMTP_FROM`, credentials). Without it the
  platform keeps working, but users only receive verification / reset links if an operator
  forwards them from the server console or verifies accounts manually.
- **HTTPS is not terminated by the app.** Put it behind a TLS reverse proxy and set
  `APP_URL=https://…` (enables `Secure` cookies, HSTS and `upgrade-insecure-requests`) and
  `TRUST_PROXY=true` only if the proxy appends the client IP to `X-Forwarded-For`.
- This is a **simulation**: there is intentionally no integration with any exchange, wallet,
  payment provider or blockchain, and none must be added.

## Further documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture, data model, ledger and engine design, risk analysis
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production deployment, reverse proxy, backups, upgrades
- [docs/SECURITY.md](docs/SECURITY.md) — security controls and operator checklist
- [docs/TESTING.md](docs/TESTING.md) — test suites and how to run them
- [docs/GUIDE.ar.md](docs/GUIDE.ar.md) — دليل التثبيت والاستخدام بالعربية
