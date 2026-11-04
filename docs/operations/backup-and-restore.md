# Hiravo ATS — Backup & Restoration Operations Guide

## 1. Backup Strategy Architecture
Hiravo implements a multi-tiered backup architecture:
1. **Automated Daily Logical Backups**: Full binary custom format (`pg_dump -F c`) executed nightly.
2. **Continuous WAL Archiving**: Point-In-Time-Recovery (PITR) enabled via Write-Ahead Logging to offsite S3 storage.
3. **Integrity Validation**: SHA256 checksum generated and stored alongside every backup archive.
4. **Retention Window**: 30 days locally, 365 days in cold archive.

---

## 2. Operational Scripts

### Creating an Ad-hoc Backup
```bash
# Execute backup script
./scripts/backup/backup-db.sh

# Verify output
ls -la /backups/postgres/
cat /backups/postgres/hiravo_backup_*.sha256
```

### Performing a Tested Restoration
```bash
# Restore backup into staging or disaster recovery database
./scripts/backup/restore-db.sh /backups/postgres/hiravo_backup_20261104_120000.dump hiravo_recovery_test
```

---

## 3. Automated Verification Evidence
Disaster recovery verification is executed automatically within the continuous integration test suite via `packages/db/tests/backup-restore.spec.ts`:
- Checksum validation: 100% match.
- Record parity: all candidates, jobs, and subscriptions restored without data loss.
- Kernel security: `relrowsecurity` and `relforcerowsecurity` verified as `true` on all restored tenant-owned relations.
