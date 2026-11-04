# ADR-0005: Split Public Careers Surface from Admin Web App

## Status
Accepted

## Context
Hiravo serves two radically distinct web user groups:
1. **Company Staff**: Heavy interactive single-page application (SPA), private session authentication, complex Kanban state, strict `no-store` cache headers, p95 < 300 ms.
2. **Candidates**: Public careers portal, fast initial page load (TTFB < 200 ms), high SEO indexing requirements, CDN caching with Incremental Static Regeneration (ISR), zero login required to apply, mobile-optimized application flows.

Bundling both into a single Next.js application creates conflicting caching policies, large bundle payloads for job seekers, and broadens the attack surface on the public internet.

## Decision
We split the web surface into two independent deployables:
1. `apps/web`: Internal staff portal (Next.js 15 App Router, dynamic rendering, authenticated routes).
2. `apps/careers`: Public careers portal (Next.js 15 App Router, edge caching, ISR, optimized for web vitals and mobile conversion).
Both applications share UI components via `packages/ui` and API DTO contracts via `packages/contracts`.

## Consequences
- **Positive**: Isolated security blast radius; aggressive CDN caching for job listings; fast candidate load times; independent deployments.
- **Negative**: Two frontend applications to build and maintain in the monorepo.
