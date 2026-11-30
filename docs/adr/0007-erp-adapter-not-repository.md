# ADR-0007: The legacy ERP is an integration port, not a repository

Status: Accepted

## Context
SuDu's customers already run an ERP (SQL Accounting, AutoCount, SAP B1). That system has its own lifecycle, identifiers, and validation, and may own production orders outright. The first design draft treated it as "just another repository"; the design review rejected that.

## Decision
Two ports. `OrderRepository` is how we store our orders. `ErpIntegrationPort` is the boundary to the external system, implemented by `LegacyErpAdapter` as an anti-corruption layer (mapping identifiers, statuses, and errors). Rollout is a strangler fig: read-only shadow first, write-through only where ownership is agreed.

## Consequences
- The adapter is a tested stub with invented fixtures; the real shape is unknown to this repo.
- Who owns an order, per capability, is an open question for SuDu, not something code can decide.
