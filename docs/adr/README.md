# Architecture decision records

Short records of the decisions that shape this codebase: the context, what was decided, what was rejected, and when to revisit. They are written for a reviewer, for the next developer, and for the AI assistant, which reads them before proposing a change that would undo one (see [AGENTS.md](../../AGENTS.md)).

| # | Decision | Status |
|---|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith in a pnpm monorepo | Accepted |
| [0002](0002-shared-zod-contracts.md) | Shared Zod contracts are the single source of truth | Accepted |
| [0003](0003-assistant-propose-then-confirm.md) | Assistant proposes, a person confirms | Accepted |
| [0004](0004-multi-tenant-from-day-one.md) | Multi-tenant from day one | Accepted |
| [0005](0005-optimistic-locking-with-if-match.md) | Optimistic locking with If-Match | Accepted |
| [0006](0006-explainable-priority-not-ml.md) | Explainable priority score, not machine learning | Accepted |
| [0007](0007-erp-adapter-not-repository.md) | The legacy ERP is an integration port, not a repository | Accepted |
| [0008](0008-server-side-summary.md) | Progress summary is computed by the server | Accepted |
| [0009](0009-board-follows-the-lifecycle.md) | The board UI follows the lifecycle, everywhere | Accepted |
| [0010](0010-sqlite-now-postgres-later.md) | SQLite for the demo, PostgreSQL as a migration project | Accepted |

New decisions get the next number. A reversed decision is not deleted: it gets a new ADR that supersedes it.
