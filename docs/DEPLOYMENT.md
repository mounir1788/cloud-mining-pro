# Deployment guide

> Deployments run in **live mode** by default (see [LIVE_MODE.md](LIVE_MODE.md)). The platform never
> holds keys and never sends funds: payouts are made by the operator.

## 0. One command on a fresh Ubuntu server (e.g. Oracle Cloud Always Free)

```bash
sudo bash deploy/install.sh
```

It installs Docker, opens ports 80/443, asks for the domain, the administrator, Gmail (App Password)
and the optional read-only Binance key, writes `.env` (mode 600) with generated secrets, starts the
stack, and serves it over HTTPS with Caddy (automatic certificate). A `*.duckdns.org` domain is kept
pointed at the server with its token. Running it again keeps `.env` and the database. On Oracle Cloud
also open TCP 80 and 443 in the VCN Security List.

## 1. Topology

```
Internet ──TLS──▶ reverse proxy (nginx / Caddy / Traefik)
                     │  X-Forwarded-For, Host preserved
                     ▼
               app  (Next.js standalone, :3000, stateless — scale horizontally)
                     │
worker (1+)  ──▶ PostgreSQL 16/17 ◀── backup (pg_dump loop)
```

- **app** is stateless: sessions, rate-limit counters and settings live in PostgreSQL, so several
  app replicas can run behind the proxy.
- **worker** may also run in several replicas: the engine is idempotent and row-locked, a second
  worker only finds nothing left to credit. One is enough.
- Instead of (or in addition to) the worker, an external scheduler can call
  `POST /api/cron/simulation` with `Authorization: Bearer $CRON_SECRET`.

## 2. Configuration

Copy `.env.example` to `.env` and fill it in. Every variable is documented in that file.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes (built automatically by Compose) | `postgresql://user:pass@host:5432/db?schema=public` |
| `APP_SECRET` | yes | ≥ 32 random chars (`openssl rand -base64 48`). Encrypts 2FA secrets — **changing it disables every enrolled 2FA**. |
| `APP_URL` | yes | Public base URL. `https://` turns on `Secure` cookies, HSTS and `upgrade-insecure-requests`. |
| `POSTGRES_PASSWORD` | Compose | Database password for the bundled PostgreSQL. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first deploy | First administrator, created by the seed. Remove `ADMIN_PASSWORD` from `.env` afterwards. |
| `CRON_SECRET` | optional | ≥ 16 chars; enables the cron endpoint. Empty = endpoint answers 503. |
| `TRUST_PROXY` | behind a proxy | `true` only if the proxy **appends** the client IP to `X-Forwarded-For`. Otherwise clients could spoof their IP for rate limiting and audit logs. |
| `SERVER_ACTIONS_ALLOWED_ORIGINS` | rarely | Extra host names allowed to post Server Actions when a proxy rewrites `Host`. |
| `SMTP_*` | optional | Without `SMTP_HOST` + `SMTP_FROM` e-mails are logged, not delivered. |
| `SIMULATION_TICK_SECONDS` | optional | Worker interval (default 300, minimum 30). |
| `BACKUP_INTERVAL_SECONDS`, `BACKUP_RETENTION_DAYS` | optional | Backup service schedule and retention. |
| `APP_PORT`, `APP_BIND` | Compose | Published port and host address (`127.0.0.1` behind a local reverse proxy). |
| `PLATFORM_MODE` | optional | `simulation` (default) or `live`. Live needs a **fresh database** — see [LIVE_MODE.md](LIVE_MODE.md). |
| `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET` | live deposits | Both required to accept deposits; IPN URL `${APP_URL}/api/payments/nowpayments`. `NOWPAYMENTS_PRICE_CURRENCY` defaults to `usd`. |
| `NOWPAYMENTS_PAY_CURRENCY` | optional (live) | Coin paid on the gateway page; default `usdtbsc` (USDT BEP20), `any` lets the customer choose. |
| `BSC_DEPOSIT_ADDRESS`, `BSC_RPC_URL` | optional (live) | Enable direct USDT (BEP20) deposits to your own BSC address, verified on-chain via the RPC. `BSC_USDT_CONTRACT` defaults to the USDT token (18 decimals). |
| `BINANCE_API_KEY`, `BINANCE_API_SECRET` | optional (live) | Read-only key of your own Binance account when `BSC_DEPOSIT_ADDRESS` is its USDT BEP20 deposit address: deposits are matched automatically (also Binance internal transfers). With it, `BSC_RPC_URL` is optional. `BINANCE_API_URL` (default `https://api.binance.com`), `BINANCE_DEPOSIT_NETWORK` (default `BSC`). Check with `npm run binance:check`. |
| `ANTPOOL_API_KEY`, `ANTPOOL_API_SECRET`, `ANTPOOL_USER_ID` | optional (live) | Read-only key for the admin connection test. |

The server validates the configuration at start-up (`src/instrumentation.ts`) and refuses to
start with a clear message listing every missing or invalid variable. In live mode it also
refuses to start if the database contains simulation data.

Never commit `.env`; never prefix a secret with `NEXT_PUBLIC_` (nothing in this project does).

## 3. Docker Compose (single host)

```bash
cp .env.example .env && $EDITOR .env
docker compose up -d --build
docker compose ps                     # db, app, worker, backup: running; migrate: exited (0)
curl -fsS http://localhost:3000/api/health
```

Start-up order: `db` (healthy) → `migrate` (migrations + idempotent seed) → `app`, `worker`, `backup`.
The `app` container runs as an unprivileged user and has a Docker `HEALTHCHECK` on `/api/health`.
PostgreSQL is not published on the host.

Images: `runner` (web app, ≈ 500 MB, Next.js standalone output only) and `tools` (worker,
migrations, CLI — it keeps the full `node_modules` because it runs TypeScript through `tsx`).

**Building behind a TLS-inspecting proxy** (corporate networks): `npm ci` fails with
`SELF_SIGNED_CERT_IN_CHAIN`. Pass the proxy's CA certificate as a build secret — it is used only
during `npm ci` and is not stored in the image:

```bash
docker build --secret id=extra_ca,src=/path/to/proxy-ca.pem --target runner -t cloud-mining-pro-app .
docker build --secret id=extra_ca,src=/path/to/proxy-ca.pem --target tools  -t cloud-mining-pro-worker .
docker tag cloud-mining-pro-worker cloud-mining-pro-migrate
docker compose up -d --no-build
```

### Reverse proxy example (nginx)

```nginx
server {
  listen 443 ssl http2;
  server_name mining-demo.example.com;
  ssl_certificate     /etc/letsencrypt/live/mining-demo.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/mining-demo.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

With this configuration set `APP_URL=https://mining-demo.example.com`, `TRUST_PROXY=true` and
`APP_BIND=127.0.0.1` (the app port is then only reachable through the proxy).

## 4. Without Docker

```bash
npm ci
npm run db:migrate && npm run db:seed
npm run build
# standalone output: copy static assets next to the server
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
NODE_ENV=production PORT=3000 node .next/standalone/server.js     # web app
npm run worker                                                     # simulation scheduler
```

Run both processes under a supervisor (systemd, PM2, …). The environment must be exported
(the standalone server does not read `.env` by itself).

Example systemd unit for the worker:

```ini
[Unit]
Description=Cloud Mining Pro simulation worker
After=network-online.target postgresql.service

[Service]
WorkingDirectory=/opt/cloud-mining-pro
EnvironmentFile=/opt/cloud-mining-pro/.env
ExecStart=/usr/bin/npm run worker
Restart=always
User=cloudmining

[Install]
WantedBy=multi-user.target
```

## 5. Migrations and upgrades

```bash
git pull
docker compose build
docker compose run --rm migrate        # prisma migrate deploy + idempotent seed
docker compose up -d app worker
```

`prisma migrate deploy` only applies new migrations and never resets data. Take a backup first
(next section).

## 6. Backups and restore

- **Automatic:** the `backup` service writes `backups/cloud_mining_<UTC timestamp>.dump`
  (pg_dump custom format) every `BACKUP_INTERVAL_SECONDS` and deletes files older than
  `BACKUP_RETENTION_DAYS`. Copy `./backups` off the host (object storage, another server).
- **On demand:** `./scripts/backup-db.sh [dir]` (uses `DATABASE_URL`).
- **Restore:** stop `app` and `worker`, then

  ```bash
  ./scripts/restore-db.sh backups/cloud_mining_20261205T020000Z.dump   # asks you to type "restore"
  npm run db:migrate                                                   # if the dump is older than the code
  ```

  With Compose (database not published), run the restore from the backup container:

  ```bash
  docker compose stop app worker
  docker compose exec backup sh -c 'pg_restore --clean --if-exists --no-owner --single-transaction \
    --dbname="$PGDATABASE" /backups/cloud_mining_20261205T020000Z.dump'
  docker compose run --rm migrate && docker compose up -d app worker
  ```

Test a restore regularly on a scratch database; an untested backup is not a backup.

## 7. Operations checklist

- [ ] `APP_SECRET`, `POSTGRES_PASSWORD`, `CRON_SECRET` are long random values stored in a secret manager.
- [ ] HTTPS via the reverse proxy, `APP_URL` uses `https://`, `TRUST_PROXY` set correctly.
- [ ] Administrator password changed, 2FA enabled, `ADMIN_PASSWORD` removed from `.env`.
- [ ] `security.adminRequire2fa` turned on once every staff account has 2FA.
- [ ] SMTP configured (or operators know that e-mails are only logged).
- [ ] Backups copied off-host and a restore tested.
- [ ] `/api/health` monitored; *Admin → Logs → System* reviewed for engine failures.
- [ ] The admin dashboard *Ledger consistency* card shows no inconsistency.
