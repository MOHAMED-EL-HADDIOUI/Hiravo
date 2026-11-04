# ADR-0004: Monorepo Tooling (npm workspaces + Turborepo)

## Status
Accepted

## Context
A full-stack ATS requires multiple frontend applications (`web`, `careers`), a backend API (`api`), a background worker (`worker`), and shared packages (`db`, `contracts`, `ui`, `permissions`, etc.).
The local host environment provides Node v26 and npm v12, but does not provide `pnpm` or `corepack` by default.

## Decision
We standardize on **npm workspaces + Turborepo**:
1. Workspaces are natively managed by standard npm without requiring additional package managers.
2. Turborepo handles task orchestration, parallel execution, topological sorting, and local/remote build caching.
3. If pnpm is adopted in the future, transitioning requires only switching `packageManager` and running `pnpm import`.

## Consequences
- **Positive**: Zero extra setup steps for developers; out-of-the-box compatibility with standard Node/npm environments; fast parallel task execution via Turborepo.
- **Negative**: npm uses flat `node_modules` structure rather than hardlinked symlinks, requiring disciplined workspace dependency declarations.
