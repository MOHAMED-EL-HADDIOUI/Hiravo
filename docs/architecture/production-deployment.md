# Hiravo ATS — Production Deployment Architecture

## 1. Network Topology & Container Layout

```
                                  [ Internet / Enterprise Clients ]
                                                │
                                                ▼ (HTTPS / TLS 1.3)
                                  ┌───────────────────────────┐
                                  │   Reverse Proxy / Ingress │
                                  │   (Cloudflare / NGINX)    │
                                  └─────────────┬─────────────┘
                                                │
                 ┌──────────────────────────────┴──────────────────────────────┐
                 │                                                             │
                 ▼                                                             ▼
  ┌─────────────────────────────┐                               ┌─────────────────────────────┐
  │   Next.js Web / Careers     │                               │      NestJS API Gateway     │
  │   (Replicas: 2, Port: 3001) │                               │   (Replicas: 2, Port: 3000) │
  └──────────────┬──────────────┘                               └──────────────┬──────────────┘
                 │                                                             │
                 └──────────────────────────────┬──────────────────────────────┘
                                                │
                                         Internal Network
                                                │
                 ┌──────────────────────────────┼──────────────────────────────┐
                 │                              │                              │
                 ▼                              ▼                              ▼
  ┌─────────────────────────────┐┌─────────────────────────────┐┌─────────────────────────────┐
  │      BullMQ Worker          ││        Redis 7 (AOF)        ││    MinIO Object Storage     │
  │   (Replicas: 2)             ││   (Port: 6379, Password)    ││   (Private Attachments)     │
  └──────────────┬──────────────┘└──────────────┬──────────────┘└──────────────┬──────────────┘
                 │                              │                              │
                 └──────────────────────────────┴──────────────────────────────┘
                                                │
                                      Isolated Data Subnet
                                                │
                                                ▼
                                 ┌─────────────────────────────┐
                                 │   PostgreSQL 17 + pgvector  │
                                 │   (FORCE ROW LEVEL SECURITY)│
                                 └─────────────────────────────┘
```

---

## 2. Security Boundaries & Isolation Guarantees
- **Data Subnet Isolation**: PostgreSQL container and database instance accept connections exclusively from backend application containers on `hiravo-data` network.
- **Role Privilege Separation**:
  - `hiravo_owner`: DDL migrations, schema changes (BYPASSRLS enabled for migrations only).
  - `hiravo`: Runtime API connection role (NO SUPERUSER, NO BYPASSRLS, strict RLS applied).
- **Tenant Context Injection**: NestJS interceptor sets `app.tenant_id` locally per transaction (`set_config(..., true)`), discarding state automatically upon connection return.
- **Resource Limits**: CPU quotas (2 cores per container) and memory caps (2GB per API container, 8GB for PostgreSQL) prevent denial of service from rogue queries.
