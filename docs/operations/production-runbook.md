# Hiravo ATS — Production Operations Runbook

## 1. System Architecture Overview
Hiravo operates as a multi-tenant SaaS application composed of:
- **Web App / Career Portal**: Next.js 15 SSR/SSG running in containerized Node.js.
- **API Gateway**: NestJS 11 REST API with RBAC guards and tenant context interceptor.
- **Background Worker**: BullMQ worker processing transactional outbox events, AI embeddings, and webhooks.
- **Database**: PostgreSQL 17 with `pgvector` extension and strict kernel Row Level Security.
- **Cache & Message Broker**: Redis 7 Alpine with Append-Only File (AOF) persistence.
- **Object Storage**: MinIO / AWS S3 private buckets with pre-signed access tokens.

---

## 2. Service Management Commands

### Health Checks
```bash
# API Liveness & Database / Redis Connectivity
curl -f http://localhost:3000/api/v1/health

# Worker Process Status
docker-compose -f docker-compose.prod.yml ps worker

# Database Connection Pool Health
psql -U hiravo_owner -d hiravo_prod -c "SELECT count(*), state FROM pg_stat_activity GROUP BY state;"
```

### Scaling Services
```bash
# Scale API replicas to handle increased traffic
docker-compose -f docker-compose.prod.yml up -d --scale api=4

# Scale Background Worker replicas during high resume ingestion volume
docker-compose -f docker-compose.prod.yml up -d --scale worker=4
```

### Graceful Restarts
```bash
# Rolling restart of API without dropping in-flight HTTP connections
docker-compose -f docker-compose.prod.yml restart api
```

---

## 3. Maintenance Procedures

### Applying Zero-Downtime Migrations
```bash
# 1. Migrations run as migration owner role (hiravo_owner)
npm run db:migrate --workspace=@hiravo/db

# 2. Run post-migration validation
npm run test --workspace=@hiravo/db
```

### Secret Rotation Procedures
1. **JWT Secret Rotation**:
   - Update `JWT_SECRET` in environment. Existing refresh tokens remain valid until session expiration.
2. **Integration Encryption Key**:
   - Re-encrypt stored credentials with dual-key rotation script (`scripts/security/rotate-encryption-key.sh`).
3. **Database Credentials**:
   - Rotate application user `hiravo` password in PostgreSQL without altering schema owner `hiravo_owner`.
