# ADR-0007: PostgreSQL-First Search (FTS + Trigram + pgvector)

## Status
Accepted

## Context
Candidates and jobs require rich search capabilities: full-text keyword search across resumes, typo-tolerant filtering (skills, location, stage), and semantic matching based on resume embeddings.
Introducing an external search engine (e.g. OpenSearch/Elasticsearch) immediately adds synchronization infrastructure, index replication lag, multi-tenant RLS duplication in the search cluster, and significant operational cost.

## Decision
We implement a **PostgreSQL-First Search Strategy**:
1. **Full-Text Search**: Native `tsvector` generated columns with GIN indexes on candidates and jobs for keyword matching.
2. **Fuzzy Matching**: `pg_trgm` extension for typo tolerance in locations, titles, and skill tags.
3. **Semantic Matching**: `pgvector` with IVFFlat/HNSW indexes storing 1536-dimensional embeddings for candidate-to-job match scoring.
4. **Trigger for OpenSearch**: An external search cluster will be introduced only when candidate volume per tenant exceeds 250,000 rows or complex aggregation queries exceed p95 SLA targets.

## Consequences
- **Positive**: Single ACID database engine; unified multi-tenant RLS isolation; zero cross-system sync latency; simplified local development and CI testing.
- **Negative**: High write loads with GIN/HNSW indexes require tuning PostgreSQL memory parameters (`maintenance_work_mem`, `shared_buffers`).
