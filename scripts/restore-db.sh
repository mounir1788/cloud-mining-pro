#!/usr/bin/env bash
# Restore a backup produced by backup-db.sh or the backup service:
#   ./scripts/restore-db.sh backups/cloud_mining_YYYYMMDDTHHMMSSZ.dump
# WARNING: replaces the objects of the target database. Stop the app and the worker first.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE="${1:?usage: restore-db.sh <dump-file>}"
[[ -f "$FILE" ]] || { echo "No such file: $FILE" >&2; exit 1; }
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
fi
: "${DATABASE_URL:?DATABASE_URL is not set}"
URL="${DATABASE_URL%%\?*}"
read -r -p "Restore $FILE into ${URL##*@}? Existing data will be overwritten. Type 'restore' to continue: " ANSWER
[[ "$ANSWER" == "restore" ]] || { echo "Aborted."; exit 1; }
pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$URL" "$FILE"
echo "Restore complete. Run 'npm run db:migrate' if the dump predates the latest migration."
