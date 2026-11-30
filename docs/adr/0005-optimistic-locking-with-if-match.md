# ADR-0005: Optimistic locking with If-Match

Status: Accepted

## Context
Two planners changing one order at the same moment is normal. Last write wins silently loses work.

## Decision
Each order has a `version`. `PATCH` requires `If-Match: <version>` and runs `UPDATE … WHERE id = ? AND tenantId = ? AND version = ?`. Zero rows updated means `409 VERSION_CONFLICT`. The audit event is in the same transaction.

## Alternatives
- **Pessimistic locks.** Rejected: held locks across a person's think time.
- **Last write wins.** Rejected: silent loss.

## Consequences
- Proved by a concurrency test: of two simultaneous updates with the same version, exactly one wins.
- The UI updates optimistically, rolls back on error, and reloads on a conflict so the person sees the new state.
