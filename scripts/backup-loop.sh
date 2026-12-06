#!/bin/sh
# Periodic logical backups, run by the `backup` compose service (postgres image).
# Connection settings come from PGHOST / PGUSER / PGPASSWORD / PGDATABASE.
set -eu
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
mkdir -p /backups
while true; do
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  FILE="/backups/cloud_mining_${STAMP}.dump"
  if pg_dump --format=custom --no-owner --file="${FILE}.partial"; then
    mv "${FILE}.partial" "${FILE}"
    echo "[backup] ${STAMP} wrote ${FILE} ($(du -h "${FILE}" | cut -f1))"
  else
    echo "[backup] ${STAMP} FAILED" >&2
  fi
  # Drop interrupted dumps and archives older than the retention period.
  find /backups -maxdepth 1 -type f -name 'cloud_mining_*.dump.partial' -delete
  find /backups -maxdepth 1 -type f -name 'cloud_mining_*.dump' -mtime "+${RETENTION}" -delete
  sleep "${INTERVAL}"
done
