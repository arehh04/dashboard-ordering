# ADR-0008: Progress summary is computed by the server

Status: Accepted

## Context
The board loads up to 100 orders. The first version of the progress strip counted those loaded rows in the browser, so with 101 or more orders its numbers would be wrong, and they changed with the search box.

## Decision
`GET /api/orders/summary` returns counts by status, by source, and by due bucket for the whole tenant. The repository computes them with indexed `COUNT` and `GROUP BY` queries (`tenantId+status`, `tenantId+dueDate`). The store refreshes it after loads and successful status changes; if it fails, the board still works.

## Alternatives
- **Count in the browser.** Rejected: wrong past one page.
- **Load all orders.** Rejected: cost grows with the tenant.
- **A cached or materialised summary.** The next step at large scale (Redis or a summary table updated by events), not needed yet.

## Consequences
- Correct at any size, cheap (six indexed queries), and part of the repository contract, so the in-memory fake and Prisma agree.
- The same endpoint carries the automation measure (`bySource.AGENT`).
