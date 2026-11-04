#!/usr/bin/env bash
set -euo pipefail

# Hiravo Automated PostgreSQL Backup Script
BACKUP_DIR="${BACKUP_DIR:-/backups/postgres}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/hiravo_backup_${TIMESTAMP}.dump"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

mkdir -p "${BACKUP_DIR}"

echo "Starting Hiravo production backup to ${BACKUP_FILE}..."

# Execute binary custom format dump
PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-hiravo_owner}" \
  -d "${POSTGRES_DB:-hiravo_dev}" \
  -F c \
  -b \
  -v \
  -f "${BACKUP_FILE}"

# Generate SHA256 integrity checksum
sha256sum "${BACKUP_FILE}" > "${CHECKSUM_FILE}"

echo "✅ Backup completed successfully: ${BACKUP_FILE}"
echo "Checksum: $(cat "${CHECKSUM_FILE}")"

# Retention policy: remove backups older than 30 days
find "${BACKUP_DIR}" -type f -name "hiravo_backup_*.dump*" -mtime +30 -delete
echo "Retention policy executed: purged backups older than 30 days."
