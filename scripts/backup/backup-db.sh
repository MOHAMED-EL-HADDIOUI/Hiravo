#!/usr/bin/env bash
set -euo pipefail

# Hiravo Automated PostgreSQL Backup Script
BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/hiravo_backup_${TIMESTAMP}.dump"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

mkdir -p "${BACKUP_DIR}"

echo "Starting Hiravo production backup to ${BACKUP_FILE}..."

# Execute binary custom format dump
if command -v pg_dump >/dev/null 2>&1; then
  PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" pg_dump \
    -h "${POSTGRES_HOST:-localhost}" \
    -p "${POSTGRES_PORT:-5432}" \
    -U "${POSTGRES_USER:-hiravo_owner}" \
    -d "${POSTGRES_DB:-hiravo}" \
    -F c \
    -b \
    -f "${BACKUP_FILE}"
elif docker ps --format '{{.Names}}' | grep -q 'hiravo-postgres'; then
  docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" hiravo-postgres \
    pg_dump -U "${POSTGRES_USER:-hiravo_owner}" -d "${POSTGRES_DB:-hiravo}" -F c -b > "${BACKUP_FILE}"
else
  echo "Error: Neither pg_dump nor hiravo-postgres docker container found"
  exit 1
fi

# Generate SHA256 integrity checksum
sha256sum "${BACKUP_FILE}" > "${CHECKSUM_FILE}"

echo "✅ Backup completed successfully: ${BACKUP_FILE}"
echo "Checksum: $(cat "${CHECKSUM_FILE}")"

# Retention policy: remove backups older than 30 days
find "${BACKUP_DIR}" -type f -name "hiravo_backup_*.dump*" -mtime +30 -delete
echo "Retention policy executed: purged backups older than 30 days."
