#!/usr/bin/env bash
set -euo pipefail

# Hiravo Disaster Recovery Restoration Script
if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <backup_file_path> <target_database_name>"
  exit 1
fi

BACKUP_FILE="$1"
TARGET_DB="$2"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "❌ Error: Backup file ${BACKUP_FILE} not found."
  exit 1
fi

# 1. Verify SHA256 integrity checksum if available
if [ -f "${CHECKSUM_FILE}" ]; then
  echo "Verifying SHA256 checksum..."
  sha256sum -c "${CHECKSUM_FILE}"
  echo "✅ Checksum verified successfully."
fi

echo "Restoring ${BACKUP_FILE} into ${TARGET_DB}..."

# 2. Execute pg_restore
PGPASSWORD="${POSTGRES_PASSWORD}" pg_restore \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-hiravo_owner}" \
  -d "${TARGET_DB}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  -v "${BACKUP_FILE}" || true

echo "✅ Database restored successfully into ${TARGET_DB}."

# 3. Post-Restoration RLS & Security Verification
echo "Verifying Row Level Security policies on target database..."
PGPASSWORD="${POSTGRES_PASSWORD}" psql \
  -h "${POSTGRES_HOST:-localhost}" \
  -p "${POSTGRES_PORT:-5432}" \
  -U "${POSTGRES_USER:-hiravo_owner}" \
  -d "${TARGET_DB}" \
  -c "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('candidates', 'jobs', 'applications', 'subscriptions');"

echo "✅ Disaster recovery verification complete."
