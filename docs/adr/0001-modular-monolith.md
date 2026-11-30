# ADR-0001: Modular monolith in a pnpm monorepo

Status: Accepted

## Context
One developer, a few days, and a module that must later live inside a larger ERP. Microservices would cost deployment, networking and consistency work before there is a single user.

## Decision
One NestJS API with modules (`orders`, `users`, `agent`, `legacy-erp`) and inward-pointing layers inside `orders` (presentation → application → domain; infrastructure implements ports). One Vue app. A shared `packages/contracts`. pnpm workspaces, no publishing.

## Alternatives
- **Microservices now.** Rejected: all of the cost, none of the benefit at this size.
- **One flat Express app.** Rejected: no seams to extract along later.

## Consequences
- One deploy, one database, simple local runs (`pnpm dev`, `docker compose up`).
- Module boundaries are checked by review and the dependency graph, not by the runtime. The one real cycle found (`common` ↔ `users`) was fixed by moving `AuthGuard` into `users`.

## Revisit when
A module needs its own release cadence, team, or scaling profile. [DESIGN.md §14](../DESIGN.md#14-scalability-path) lists what extraction would really require.
