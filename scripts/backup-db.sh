#!/usr/bin/env bash
# One-off backup:  ./scripts/backup-db.sh [output-dir]
# Uses DATABASE_URL (read from .env when not exported). Produces a pg_dump custom-format archive.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
fi
: "${DATABASE_URL:?DATABASE_URL is not set}"
OUT_DIR="${1:-backups}"
mkdir -p "$OUT_DIR"
URL="${DATABASE_URL%%\?*}"   # pg_dump does not understand Prisma's ?schema= parameter
FILE="$OUT_DIR/cloud_mining_$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --file="$FILE" "$URL"
echo "Backup written to $FILE"
