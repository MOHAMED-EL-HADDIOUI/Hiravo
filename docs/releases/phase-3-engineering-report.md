# Hiravo ATS — Phase 3 Production Engineering Report
**Candidate Management & Intelligence Milestone**

**Release Version**: `0.3.0`  
**Date**: November 4, 2026  
**Status**: APPROVED & VERIFIED  

---

## 1. Executive Summary

Phase 3 implements the interactive recruitment pipeline, candidate profiles with activity timelines, bulk candidate management, duplicate detection with transactional merging, and resume parsing with intelligent search.

### Core Deliverables Completed
1. **Interactive Recruitment Pipeline & Kanban Board**:
   - Built responsive Kanban pipeline (`/jobs/:id/pipeline`) with `@dnd-kit/core` drag-and-drop.
   - Authoritative stage validation (`PipelineService`), verifying destination stage belongs to the job.
   - Optimistic concurrency control (OCC) using monotonic application versions (`version !== expectedVersion` throws `409 Conflict`).
   - Drag-and-drop UI with rollback on error, keyboard controls, stage counts, recruiter badges, and resume attachment indicators.
2. **Bulk Candidate Management**:
   - `BulkOperationsService` & `POST /api/v1/candidates/bulk`: stage transitions, tagging, tag removal, recruiter assignment, rejection, and archiving.
   - Transactional execution recording `bulk_operations` batch status and individual `candidate_activity` logs.
   - Asynchronous rejection notifications queued via BullMQ worker.
3. **Candidate Profiles & Activity Timeline**:
   - Comprehensive candidate profile view (`/candidates/:id`) with employment history, education, skills, applications, and GDPR consent records.
   - `candidate_notes` with author details, private note visibility, and `@mentions`.
   - Chronological `candidate_activity` timeline streaming domain events (stage changes, recruiter assignments, note events, candidate merges).
   - Resume attachments inspection with virus status verification.
4. **Candidate Duplicate Detection & Safe Merging**:
   - Exact matching on normalized email and phone.
   - Fuzzy trigram name matching via PostgreSQL `pg_trgm` (`similarity >= 0.35`) generating confidence scores.
   - Transactional merge (`POST /api/v1/candidates/merge`): safely merges duplicate into surviving candidate, re-pointing applications, attachments, notes, activities, and consents; tombstones merged candidate (`is_merged = true`); records immutable snapshot in `candidate_merge_history`.
   - Never auto-merges fuzzy duplicates without explicit API confirmation.
5. **Resume Parsing & Intelligent Search**:
   - `ResumeParserService`: extracts skills, employment history, and education from PDF attachments, saving results in `resume_extractions` and enriching candidate records.
   - PostgreSQL Full-Text Search (FTS) with `tsvector` / GIN index and `update_candidate_search_document()` trigger.
   - Hybrid faceted search (`GET /api/v1/candidates/search`): query string matching (FTS + trigram) + facets (skills, stage, recruiter, location, tags).
   - Semantic vector embeddings interface (`candidate_embeddings` with `vector(1536)` and cosine distance `<=>`).

---

## 2. Verification & Test Execution Results

All 4 test suites passed with 100% success rate:

```
 RUN  v3.2.7 C:/Users/asus/Downloads/Hiravo

 ✓ apps/api/test/phase3.spec.ts (9 tests) 973ms
   ✓ 1. Recruiter retrieves Kanban pipeline with stages, candidate cards, resume indicators, and stage counts
   ✓ 2. Authoritative stage transition enforces optimistic locking and logs timeline activity
   ✓ 3. Stage transition rejects stages belonging to other jobs or non-existent stages with 400 Bad Request
   ✓ 4. Recruiter creates candidate note with @mentions; Author or Admin can delete note
   ✓ 5. Recruiter executes bulk actions (tagging, recruiter assignment) with batch operation tracking
   ✓ 6. Duplicate detection identifies exact phone and pg_trgm fuzzy name matches
   ✓ 7. Transactional candidate merge consolidates duplicate into primary candidate without data loss
   ✓ 8. Resume parser extracts structured data and Intelligent Search filters via FTS and skills
   ✓ 9. Cross-tenant isolation blocks Tenant B from accessing Tenant A pipeline, notes, duplicates, and merges

 ✓ apps/api/test/iam.spec.ts (8 tests) 822ms
 ✓ apps/api/test/phase2.spec.ts (7 tests) 732ms
 ✓ packages/db/tests/rls.spec.ts (13 tests) 217ms

 Test Files  4 passed (4)
      Tests  37 passed (37)
   Duration  10.04s
```

### Monorepo Validation
- **Turborepo Monorepo Typecheck**: `npm run typecheck` — 12/12 tasks successful.
- **Turborepo Production Build**: `npm run build` — 8/8 tasks successful (`@hiravo/api`, `@hiravo/web`, `@hiravo/careers`, `@hiravo/worker`, `@hiravo/db`, `@hiravo/contracts`, `@hiravo/permissions`, `@hiravo/logger`).
- **PostgreSQL RLS**: All 24 tenant-owned tables enforce `FORCE ROW LEVEL SECURITY`.
