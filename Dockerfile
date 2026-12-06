# syntax=docker/dockerfile:1.7
# Cloud Mining Pro — SIMULATION platform. Multi-stage build:
#   runner : Next.js standalone server (web app)
#   tools  : full toolchain for migrations, seed, simulation worker and CLI scripts

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && apt-get clean
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# postinstall runs `prisma generate`; DATABASE_URL is only read lazily, a placeholder is enough here.
# Behind a TLS-inspecting proxy, pass its CA certificate as an optional build secret:
#   docker build --secret id=extra_ca,src=/path/to/proxy-ca.pem ...
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -s /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
    DATABASE_URL="postgresql://build:build@localhost:5432/build" npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
 && DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    APP_SECRET="build-time-placeholder-not-used-at-runtime-000" \
    npm run build

# ───────── Web application ─────────
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates curl \
 && apt-get clean \
 && groupadd --system --gid 1001 app \
 && useradd --system --uid 1001 --gid app app
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]

# ───────── Migrations / seed / worker / scripts ─────────
FROM deps AS tools
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client \
 && apt-get clean
COPY --from=build /app/src ./src
COPY --from=build /app/worker ./worker
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/tsconfig.json ./tsconfig.json
RUN groupadd --system --gid 1001 app \
 && useradd --system --uid 1001 --gid app app \
 && chown -R app:app /app
USER app
CMD ["npm", "run", "worker"]
