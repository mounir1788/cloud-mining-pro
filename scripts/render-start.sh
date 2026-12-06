#!/bin/sh
# Start-up on a single-container host: migrations (never reset data) → idempotent seed → web server.
set -e
npx prisma migrate deploy
npx prisma db seed
cd .next/standalone
exec node server.js
