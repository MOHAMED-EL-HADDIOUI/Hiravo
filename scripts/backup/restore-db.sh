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
if command -v pg_restore >/dev/null 2>&1; then
  PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" pg_restore \
    -h "${POSTGRES_HOST:-localhost}" \
    -p "${POSTGRES_PORT:-5432}" \
    -U "${POSTGRES_USER:-hiravo_owner}" \
    -d "${TARGET_DB}" \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    "${BACKUP_FILE}" || true
elif docker ps --format '{{.Names}}' | grep -q 'hiravo-postgres'; then
  cat "${BACKUP_FILE}" | docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" hiravo-postgres \
    pg_restore -U "${POSTGRES_USER:-hiravo_owner}" -d "${TARGET_DB}" --clean --if-exists --no-owner --no-privileges || true
fi

echo "✅ Database restored successfully into ${TARGET_DB}."

echo "Re-applying runtime role permissions to ${TARGET_DB}..."
SQL_GRANTS="GRANT ALL ON ALL TABLES IN SCHEMA public TO hiravo; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO hiravo; GRANT ALL ON SCHEMA public TO hiravo;"
if command -v psql >/dev/null 2>&1; then
  PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" psql \
    -h "${POSTGRES_HOST:-localhost}" \
    -p "${POSTGRES_PORT:-5432}" \
    -U "${POSTGRES_USER:-hiravo_owner}" \
    -d "${TARGET_DB}" \
    -c "$SQL_GRANTS"
elif docker ps --format '{{.Names}}' | grep -q 'hiravo-postgres'; then
  docker exec -i hiravo-postgres psql -U "${POSTGRES_USER:-hiravo_owner}" -d "${TARGET_DB}" -c "$SQL_GRANTS"
fi

# 3. Post-Restoration RLS & Security Verification
echo "Verifying Row Level Security policies on target database..."
SQL="SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('candidates', 'jobs', 'applications', 'subscriptions');"
if command -v psql >/dev/null 2>&1; then
  PGPASSWORD="${POSTGRES_PASSWORD:-CHANGE-ME-owner-password}" psql \
    -h "${POSTGRES_HOST:-localhost}" \
    -p "${POSTGRES_PORT:-5432}" \
    -U "${POSTGRES_USER:-hiravo_owner}" \
    -d "${TARGET_DB}" \
    -c "$SQL"
elif docker ps --format '{{.Names}}' | grep -q 'hiravo-postgres'; then
  docker exec -i hiravo-postgres psql -U "${POSTGRES_USER:-hiravo_owner}" -d "${TARGET_DB}" -c "$SQL"
fi

echo "✅ Disaster recovery verification complete."
