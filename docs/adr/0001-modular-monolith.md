# ADR-0001: Modular Monolith Architecture

## Status
Accepted

## Context
Hiravo is an Applicant Tracking System (ATS) SaaS serving mid-market and enterprise tenants. The application demands high cohesion between hiring modules (Jobs, Candidates, Pipeline, Interviews, Scorecards, Offers, Billing).
Microservices at this stage introduce distributed transaction failures, network latency, difficult cross-service refactoring, and significant DevOps overhead. A pure unstructured monolith, however, tends to degrade into tight coupling and untangled spaghetti code.

## Decision
We adopt a **NestJS Modular Monolith** with strict domain boundaries:
1. Each business domain is encapsulated in an independent NestJS module with its own internal services and repositories.
2. Cross-domain synchronous access is permitted only through strongly-typed exported `FacadeService` interfaces.
3. Cross-domain asynchronous side-effects must use Domain Events committed via the Transactional Outbox pattern.
4. Direct cross-module imports and direct cross-module database table joins are prohibited and enforced by ESLint.

## Consequences
- **Positive**: Low deployment complexity (single container image for API, shared image for workers), zero distributed network latency, single database transaction guarantees where needed, and clear seams if a module must be extracted into a standalone microservice later.
- **Negative**: Requires strict discipline and automated lint rules to prevent leaky abstractions and unauthorized direct imports.
