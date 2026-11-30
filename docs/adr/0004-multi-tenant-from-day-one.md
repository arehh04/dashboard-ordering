# ADR-0004: Multi-tenant from day one

Status: Accepted

## Context
SuDu serves many manufacturers. Adding tenancy later means touching every query and every test.

## Decision
Every table carries `tenantId`, taken from the token, never from a request. The repository takes `tenantId` on every call. Unique keys are per tenant (`UNIQUE(tenantId, code)`). An id from another tenant behaves as `404`.

## Alternatives
- **Single tenant now, add later.** Rejected: the retrofit is the expensive part.
- **Database per tenant.** Strong isolation, heavy operations; a later option for large customers.

## Consequences
- Tenant isolation has its own tests at repository, service, HTTP, and assistant level.
- PostgreSQL row-level security is the documented defence-in-depth step.
