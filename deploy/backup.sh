#!/usr/bin/env bash
set -euo pipefail

# Nightly backup script for Aliabad Melk (PostgreSQL + private storage archive)
# Configure BACKUP_DIR and PG_DB_NAME via environment before enabling via cron/systemd.

BACKUP_DIR="${BACKUP_DIR:-/opt/aliabadmelk/backups}"
PG_DB_NAME="${PG_DB_NAME:-aliabadmelk}"
PRIVATE_STORAGE_DIR="${PRIVATE_STORAGE_DIR:-/opt/aliabadmelk/var/private-docs}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

pg_dump --format=custom --no-owner --no-acl "$PG_DB_NAME" > "${BACKUP_DIR}/db-${STAMP}.dump"
if [ -d "$PRIVATE_STORAGE_DIR" ]; then
  tar -czf "${BACKUP_DIR}/private-docs-${STAMP}.tar.gz" -C "$(dirname "$PRIVATE_STORAGE_DIR")" "$(basename "$PRIVATE_STORAGE_DIR")"
fi

find "$BACKUP_DIR" -type f -mtime "+${RETENTION_DAYS}" -delete
echo "Backup completed: ${STAMP}"
