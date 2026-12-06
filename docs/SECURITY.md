# Security

Cloud Mining Pro handles only **virtual** demo balances, but it is built with the controls of a real
financial application: the same mistakes (double spending, broken access control, stolen sessions)
would make the simulation untrustworthy. This document lists the controls and the operator
responsibilities. The threat analysis is in [ARCHITECTURE.md §5](ARCHITECTURE.md#5-security-risk-analysis).

## 1. Honesty controls (no real-money confusion)

- Permanent demo banner rendered by the root layout (hard-coded, not editable from the CMS).
- Every amount carries *DEMO* / *SIMULATED* / *virtual* wording; plan cards carry
  *“SIMULATION ONLY — No real mining equipment or cryptocurrency returns are involved.”*;
  deposit receipts carry *“This is a simulated transaction. No USDT has been transferred.”*
- No payment gateway, wallet address, blockchain confirmation or transaction hash exists in the
  code base. Internal references look like `SIM-DEP-20261205-K7Q2M9XA`.
- Withdrawals end in *Completed (simulation only)* and never move anything outside the database.

## 2. Authentication

| Control | Implementation |
|---|---|
| Password hashing | Argon2id (`@node-rs/argon2`, 19 MiB memory, t=2, p=1 — OWASP baseline) |
| Password policy | ≥ 10 characters with letters and digits, max 128 |
| Brute force | DB-backed rate limits per IP (30 / 15 min) and per e-mail (10 / 15 min); account locked 15 min after 8 failures; generic “invalid e-mail or password” message |
| Sessions | 256-bit random opaque token, only its SHA-256 stored; cookie `HttpOnly`, `SameSite=Lax`, `Secure` when `APP_URL` is https; 7-day expiry; server-side revocation; list & revoke in *Settings* |
| Session fixation | A new session is created at every login; password change / reset revokes the other sessions |
| 2FA | TOTP (RFC 6238, ±1 step, replay protection), secret encrypted with AES-256-GCM (`APP_SECRET`), 10 single-use hashed backup codes, rate-limited verification, a 2FA-pending session grants no access |
| E-mail verification / reset | single-use tokens, SHA-256 stored, 24 h / 1 h expiry, reset answers identically whether the e-mail exists or not |
| Token hygiene | one-time links are **redacted** (`token=[redacted]`) in the stored e-mail outbox; the full message is printed only on the server console when SMTP is not configured; error logs never contain query strings |

## 3. Authorization

- Roles `USER`, `SUPPORT`, `ADMIN` with a permission matrix in `src/server/auth/rbac.ts`.
- **Every page** calls `requireUser()` / `requirePermission()` (layouts are not trusted alone,
  because they do not re-run on client navigation) and **every Server Action** re-checks its
  permission before calling a service.
- `src/proxy.ts` only performs an *optimistic* redirect when the session cookie is missing; it is
  never the security boundary.
- Ownership checks on every user-scoped query (tickets, sessions, contracts, notifications) —
  no IDOR through IDs in forms or URLs.
- Administrators cannot change their own role, status or balance (`CANNOT_MODIFY_SELF`).
- Optional mandatory 2FA for staff (`security.adminRequire2fa`).

## 4. Financial integrity (demo ledger)

- Balances change **only** through `src/server/services/ledger.ts`, inside a database
  transaction holding a `SELECT … FOR UPDATE` lock on the wallet row.
- Exact arithmetic: PostgreSQL `NUMERIC(20,8)` + `decimal.js`; no floating point; `CHECK`
  constraints keep balances ≥ 0.
- Idempotency keys on deposits, withdrawals, plan activations and every ledger entry; the forms
  send a key that survives retries and is renewed after success, so double clicks and replayed
  requests cannot duplicate an operation.
- Rewards: unique `(contract, UTC date)` + unique ledger key + contract row lock → never paid twice,
  even with concurrent workers.
- Review transitions lock the deposit / withdrawal row (`SELECT … FOR UPDATE`) and re-check its
  status inside the transaction, so two admins cannot confirm or approve the same request twice.
- The admin overview runs a ledger consistency check (wallet balances = Σ ledger, chained
  before/after balances).
- The browser never computes balances; it only displays values rendered by the server.

## 5. Web application protections

| Threat | Control |
|---|---|
| CSRF | Mutations are Server Actions (POST) — Next.js rejects requests whose `Origin` does not match `Host` (plus `SERVER_ACTIONS_ALLOWED_ORIGINS`); cookies are `SameSite=Lax`; the cron endpoint uses a Bearer secret instead of cookies; `form-action 'self'` in the CSP |
| XSS | React escaping, no `dangerouslySetInnerHTML` with user or CMS content, CMS text rendered as text; CSP: `script-src 'self' 'nonce-…' 'strict-dynamic'` with a fresh nonce per request, `object-src 'none'`, `base-uri 'self'` |
| SQL injection | Prisma parameterized queries; the few raw queries use tagged templates (`$queryRaw\`…\``) which bind parameters |
| Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` |
| MIME sniffing / referrer leaks | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` |
| Transport | HSTS and `upgrade-insecure-requests` when `APP_URL` is https |
| Open redirects | `safeNext()` only accepts same-site relative paths for `?next=` |
| Input validation | Zod schemas on every action and service input; amounts validated as decimal strings with min/max/daily limits |
| Abuse | Rate limits on registration, login, 2FA, password reset, verification e-mails, contact form and support tickets (PostgreSQL counters shared by all instances) |

**Why `style-src 'unsafe-inline'`?** Radix UI (positioning), Recharts (SVG layout) and the toast
library set `style` attributes at runtime, which a nonce cannot cover. Inline *scripts* remain
blocked; inline styles cannot execute code.

## 6. Client IP and `TRUST_PROXY`

Rate limiting and audit logs use the client IP. Next.js fills `X-Forwarded-For` with the socket
address **only when the header is absent**, so a client talking to the app directly can send its
own value. Therefore:

- `TRUST_PROXY=false` (default): the IP is still read from `X-Forwarded-For` as set by Next.js; only
  expose the app directly for local use.
- Behind a reverse proxy that **appends** the real client address
  (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`), set `TRUST_PROXY=true`: the
  **last** entry (added by your proxy) is used and spoofed entries are ignored. Do not publish the
  app port directly in that setup (`APP_BIND=127.0.0.1`).

## 7. Secrets and configuration

- Secrets exist only as server environment variables (`APP_SECRET`, `CRON_SECRET`,
  `POSTGRES_PASSWORD`, `SMTP_PASSWORD`, `ADMIN_PASSWORD`). Nothing secret uses the
  `NEXT_PUBLIC_` prefix, so nothing secret reaches the browser bundle.
- Configuration is validated with Zod when the server starts; empty variables count as unset.
- `.env` is git- and docker-ignored; `.env.example` contains no real values.
- Constant-time comparison for the cron secret.

## 8. Logging and audit

- `audit_logs`: actor, action, entity, before/after values, IP and user agent for every
  administrative and security-relevant change (logins, 2FA, password changes, reviews,
  adjustments, settings, plans, CMS, suspensions).
- `system_logs`: engine runs, pauses, failures, unhandled server errors (without query strings),
  rejected cron calls.
- Both are visible in *Admin → Logs*. Passwords, tokens, TOTP secrets and backup codes are never logged.

## 9. Backups

Automatic `pg_dump` backups with retention (Compose `backup` service) and scripts for on-demand
backup and confirmed restore — see [DEPLOYMENT.md §6](DEPLOYMENT.md#6-backups-and-restore).
Backups contain password hashes and encrypted 2FA secrets: store them encrypted and access-controlled.

## 10. Operator checklist

1. Generate strong `APP_SECRET`, `POSTGRES_PASSWORD`, `CRON_SECRET`; keep them in a secret manager.
2. Serve over HTTPS only; set `APP_URL=https://…`; set `TRUST_PROXY` correctly.
3. Change the seeded administrator password, enable 2FA, remove `ADMIN_PASSWORD` from `.env`,
   then enable `security.adminRequire2fa`.
4. Configure SMTP or establish a manual verification procedure.
5. Keep dependencies updated (`npm audit`, rebuild the image) and re-run the test suites.
6. Ship backups off-host and test restores.

## Reporting a vulnerability

Please report security issues privately to the operator of your deployment rather than opening a
public issue.
