# Hiravo ATS — Disaster Recovery & Business Continuity Runbook

## 1. Disaster Recovery Objectives
- **Recovery Point Objective (RPO)**: ≤ 15 minutes (maximum acceptable data loss).
- **Recovery Time Objective (RTO)**: ≤ 30 minutes (maximum acceptable downtime until full service restoration).

---

## 2. Emergency Escalation & Incident Classification

| Severity Level | Definition | Response Time | Action |
| :--- | :--- | :--- | :--- |
| **SEV-1 (Critical)** | Complete platform outage, database corruption, or data loss | Immediate (≤ 5 mins) | Invoke DR team, initiate failover / restoration |
| **SEV-2 (High)** | Single service outage (e.g. MinIO down, BullMQ queue stalled) | ≤ 15 mins | Restart service, switch to standby |
| **SEV-3 (Moderate)** | Non-blocking degradation (e.g. AI provider outage) | ≤ 1 hour | Graceful fallback, log provider incident |

---

## 3. Database Restoration Procedure

In the event of database failure or corrupted state:

```bash
# 1. Stop incoming API traffic to prevent partial state writes
docker-compose -f docker-compose.prod.yml stop api worker

# 2. Identify latest verified backup and checksum
BACKUP_FILE=$(ls -t /backups/postgres/hiravo_backup_*.dump | head -n 1)
echo "Selected backup: ${BACKUP_FILE}"

# 3. Verify SHA256 integrity checksum
sha256sum -c "${BACKUP_FILE}.sha256"

# 4. Execute restoration script into target database
./scripts/backup/restore-db.sh "${BACKUP_FILE}" "hiravo_prod"

# 5. Verify RLS and tenant isolation post-restore
psql -U hiravo_owner -d hiravo_prod -c "
  SELECT relname, relrowsecurity, relforcerowsecurity 
  FROM pg_class 
  WHERE relname IN ('candidates', 'jobs', 'applications', 'subscriptions');
"

# 6. Restart API and Worker services
docker-compose -f docker-compose.prod.yml start api worker

# 7. Execute health check
curl -f http://localhost:3000/api/v1/health
```

---

## 4. Object Storage Recovery
- MinIO data volume replicated via S3 bucket sync.
- Resumes and attachments verified against stored `file_hash_sha256` in PostgreSQL `attachments` table.
