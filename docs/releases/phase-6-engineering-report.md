# HIRAVO ATS — PHASE 6 ENGINEERING REPORT
## AI Recruitment Intelligence & Recruiter Copilot

**Release Date:** November 4, 2026  
**Status:** Complete & Fully Verified  
**Git Scope:** Phase 6 Implementation & Validation  

---

### 1. Executive Summary

Phase 6 transforms Hiravo into an AI-powered, multilingual recruitment intelligence platform. The architecture strictly adheres to an **assistive decision-support paradigm**: AI accelerates candidate screening, semantic search, multilingual resume comprehension, grounded knowledge retrieval, and interview preparation, while **all final recruitment decisions remain under authorized human control**.

All AI features strictly enforce PostgreSQL 17 `FORCE ROW LEVEL SECURITY` across 7 newly introduced database tables, preventing cross-tenant data leakage, prompt injection vulnerabilities, and unauthorized disclosure of private notes or confidential compensation data.

---

### 2. Architecture & Key Workstreams

```
                                      ┌────────────────────────────────────────────────┐
                                      │           Recruiter Copilot Web UI             │
                                      │  (/copilot, /candidates/search, /candidates)   │
                                      └───────────────────────┬────────────────────────┘
                                                              │
                                                  REST API / SSE Streams
                                                              │
                                      ┌───────────────────────▼────────────────────────┐
                                      │              Hiravo API Gateway                │
                                      │        (NestJS + Role Authorization)           │
                                      └───────────────────────┬────────────────────────┘
                                                              │
             ┌────────────────────────────────────────────────┼────────────────────────────────────────────────┐
             │                                                │                                                │
┌────────────▼────────────┐                     ┌─────────────▼─────────────┐                    ┌─────────────▼─────────────┐
│   Resume Intelligence   │                     │     Recruiter Copilot     │                    │  Semantic & Hybrid Search │
│  - Malware check        │                     │  - Grounded RAG retrieval │                    │  - pgvector (1536d)       │
│  - Multilingual (EN/FR/AR)                    │  - Citation validation    │                    │  - PostgreSQL FTS / Trgm  │
│  - Chunking & Embeddings│                     │  - Safety & injection guard│                   │  - Candidate deduplication│
└────────────┬────────────┘                     └─────────────┬─────────────┘                    └─────────────┬─────────────┘
             │                                                │                                                │
             └────────────────────────────────────────────────┼────────────────────────────────────────────────┘
                                                              │
                                                Tenant-Context SQL / Vector
                                                              │
                                      ┌───────────────────────▼────────────────────────┐
                                      │     PostgreSQL 17 Database (FORCE RLS)         │
                                      │  - ai_model_configs       - document_chunks    │
                                      │  - candidate_match_results- ai_conversations   │
                                      │  - ai_messages            - ai_usage_logs      │
                                      │  - recruiter_saved_searches                    │
                                      └────────────────────────────────────────────────┘
```

#### A. Multilingual Resume Intelligence Pipeline
- **Document Extractors**: Integrated `pdf-parse-fork` and `mammoth` for high-throughput text extraction from raw PDF and DOCX attachments.
- **Fail-Closed Malware Guard**: Rejects parsing attempts if the attachment's `virus_scan_status` is not explicitly `clean`.
- **Language Detection & Normalization**:
  - Deterministic regex classification for English, French, and Arabic (`[\u0600-\u06FF]`).
  - Arabic text normalization: strips diacritics (Tashkeel: Fatha, Damma, Kasra, Shadda, Sukun), normalizes Alef forms (`أ, إ, آ -> ا`), and normalizes Teh Marbuta (`ة -> ه`).
  - French text processing: supports accented diacritics (`é, è, ê, ë, à, â, ô, û, î, ï, ç`) with localized accent preservation.
- **Traceable Chunking**: Chunks normalized resume documents into overlapping segments, hashes content, and indexes unit embeddings (`vector(1536)`).

#### B. Explainable Candidate-Job Matching Engine
- **Traceable Scoring**: Computes compatibility percentages broken down by required skills, experience seniority, and educational requirements.
- **Evidence Spans**: Every positive score links directly to verified candidate data and textual excerpts.
- **Calibrated Abstention**: When candidate background data is insufficient or absent, the matching engine explicitly marks `isAbstained: true` with an explanatory reason (`"Insufficient candidate data: no employment history, education, or skills recorded"`), preventing hallucinated qualifications.

#### C. Recruiter Copilot & Grounded RAG Knowledge
- **Grounded Responses**: Embeds candidate profiles, resumes, and interview evaluations into conversational context with citations.
- **Access-Controlled Retrieval**: Automatically masks confidential compensation data from retrieved chunks if the user lacks `OFFERS_COMPENSATION_READ`.
- **Prompt Injection Defense**: Evaluates incoming queries for system prompt override attempts (e.g., `"ignore previous instructions"`, `"drop database"`, or payload exfiltration), safely refusing execution with clear audit trails.
- **Structured Tool Execution**: Simulates candidate search and status inspection within conversational boundaries.

#### D. Interview Intelligence
- **Competency-Based Briefings**: Generates structured interview question suggestions tailored to job requirements and candidate background gaps.
- **Evaluation Summaries & Conflict Detection**: Aggregates submitted interviewer scorecards, highlights scorecard divergences across reviewers, and surfaces conflicting hiring recommendations.

#### E. AI Governance, Token Metering & Budgeting
- **Per-Tenant Configuration**: Company Admins can configure provider defaults (`mock`, `openai`, `anthropic`, `gemini`), model names, and monthly USD spend caps via `/api/v1/ai/governance/config`.
- **Usage Telemetry**: Tracks request counts, prompt/completion tokens, and accumulated cost per tenant in `ai_usage_logs`. Queries enforce hard budget caps and provide telemetry via `/api/v1/ai/governance/usage`.

---

### 3. Database Schema & RLS Security

7 new tables created in `@hiravo/db/src/schema/ai.ts` with `FORCE ROW LEVEL SECURITY`:

| Table | Purpose | RLS Policy |
| :--- | :--- | :--- |
| `ai_model_configs` | Per-tenant model providers & monthly spend limits | `tenant_id = current_setting('app.current_tenant_id')` |
| `document_chunks` | Chunked resume & job text with `vector(1536)` | `tenant_id = current_setting('app.current_tenant_id')` |
| `candidate_match_results` | Traceable match scores, evidence spans, missing skills | `tenant_id = current_setting('app.current_tenant_id')` |
| `ai_conversations` | Multi-turn conversational Recruiter Copilot threads | `tenant_id = current_setting('app.current_tenant_id')` |
| `ai_messages` | Grounded chat messages, citations, and tool calls | `tenant_id = current_setting('app.current_tenant_id')` |
| `ai_usage_logs` | Token consumption, latency, and cost telemetry | `tenant_id = current_setting('app.current_tenant_id')` |
| `recruiter_saved_searches` | Saved natural language & semantic search queries | `tenant_id = current_setting('app.current_tenant_id')` |

---

### 4. Verification & Test Evidence

#### Full Vitest Regression Suite (WSL PostgreSQL 17)
```
 ✓ packages/db/tests/rls.spec.ts (16 tests) 790ms
 ✓ apps/api/test/iam.spec.ts (8 tests) 1326ms
 ✓ apps/api/test/phase5.spec.ts (17 tests) 1314ms
 ✓ apps/api/test/phase3.spec.ts (9 tests) 1128ms
 ✓ apps/api/test/phase2.spec.ts (7 tests) 904ms
 ✓ apps/api/test/phase6.spec.ts (14 tests) 829ms
 ✓ apps/api/test/phase4.spec.ts (15 tests) 760ms

 Test Files  7 passed (7)
      Tests  86 passed (86)
   Duration  26.00s
```

#### Monorepo Builds & Typecheck
- `npm run typecheck`: 12/12 successful tasks, 0 type errors across 9 packages.
- `npm run build`: 8/8 successful tasks (including `@hiravo/web` Next.js 15 build, `@hiravo/careers`, `@hiravo/api` NestJS build, `@hiravo/worker`).
