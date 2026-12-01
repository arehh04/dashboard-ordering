# Requirements and traceability

The pre-task brief, restated as numbered requirements. Each row says where it is built and which automated test proves it, so a reviewer can check any claim in one click.

This is also the first file the AI assistant reads before changing behaviour (see [AGENTS.md](../AGENTS.md)): a change that touches a requirement must keep its proving test green, or change the test on purpose and say so.

Status key: **Done**, **Partial** (built with a stated gap), **Not done**.

## Functional (from the brief)

| ID | Requirement | Status | Where it is built | Proved by |
|---|---|---|---|---|
| F-1 | List production orders with Order ID, Product, Quantity, Status, Due date | Done | `GET /api/orders` (filters, search, sort, pagination). UI: board (`OrderBoard.vue`, `OrderCard.vue`) and list (`OrderTable.vue`) | `orders.e2e.test.ts`, `order.service.test.ts` (list, paginate, priority sort), `OrderTable.test.ts`, `OrderCard.test.ts` |
| F-2 | Create an order: product name, numeric quantity, date picker | Done | `POST /api/orders`; `OrderForm.vue` in `NewOrderDialog.vue` (native date input); or the assistant ("Create an order for 200 brackets due Friday") | `OrderForm.test.ts`, `order.service.test.ts` (create), `orders.e2e.test.ts`, `agent.e2e.test.ts` |
| F-3 | Update status (toggle Pending ⇄ In Progress) | Done | `PATCH /api/orders/:id` with `If-Match`; card button, drag and drop, panel steps, list buttons, assistant | `order-state-machine.test.ts`, `orders.e2e.test.ts` (409s), `OrderCard.test.ts` (drag and drop), `boardActions.test.ts`, `OrderPanel.test.ts` |
| F-4 | Input validation and error handling | Done | Shared Zod schemas in `packages/contracts`; one error shape; `AppExceptionFilter` | `contracts/src/order.test.ts`, `orders.e2e.test.ts` (validation details, malformed JSON, error shape) |
| F-5 | Responsive and accessible UI | Done | Board columns reflow to one column; panel becomes a full-screen sheet on phones; labels, `aria-live`, focus management, text plus glyph (never colour alone) | `OrderForm.test.ts` (ARIA wiring), `ProgressSummary.test.ts` (text alternative), `OrderPanel.test.ts` (Escape, focus), `phone.spec.ts` (390px: no sideways scroll, full-screen sheet) |
| F-6 | Pinia state management | Done | `stores/orders.ts` (optimistic update with rollback, conflict refresh, summary), `stores/auth.ts` | `orders.test.ts`, `auth.test.ts` |
| F-7 | A database with schema and seed data | Done | Prisma on SQLite: `apps/api/prisma/schema.prisma`, `prisma/seed.ts` | Repository contract suite runs against real SQLite, and against real PostgreSQL in CI (`prisma-order.repository.test.ts`) |

## Testing and documentation (from the brief)

| ID | Requirement | Status | Where | Proved by |
|---|---|---|---|---|
| T-1 | At least two backend unit tests; frontend tests optional | Done | 251 tests: contracts 19, API 142, web 90 | `pnpm test` |
| T-2 | A testing strategy | Done | [README › Testing](../README.md#4-testing) | |
| T-3 | The main flows work in a real browser, repeatably, with evidence | Done | 25 Playwright tests in `apps/e2e` against a mocked API; screenshots of each step; run in CI (`.github/workflows/ci.yml`) | `pnpm e2e` |
| D-1 | README: setup, tech choices, architecture, scalability, assumptions | Done | [README](../README.md) | |
| D-2 | A paragraph for non-technical stakeholders on automating 80% of routine work | Done | [README › For stakeholders](../README.md#for-stakeholders-automating-80-of-routine-work) | |
| D-3 | How AI was used | Done | [AI-WORKFLOW.md](AI-WORKFLOW.md) | |

## Optional (from the brief)

| ID | Requirement | Status | Where | Proved by |
|---|---|---|---|---|
| O-1 | Authentication | Done | JWT (15 min), Argon2id, login throttling, role matrix (`manager`, `viewer`) | `auth.service.test.ts`, `orders.e2e.test.ts` (roles, rate limit) |
| O-2 | An AI feature | Done | Assistant with propose then confirm ([ADR-0003](adr/0003-assistant-propose-then-confirm.md)); explainable priority score ([ADR-0006](adr/0006-explainable-priority-not-ml.md)) | `agent.service.test.ts`, `agent.e2e.test.ts`, `mock-model.provider.test.ts`, `priority.test.ts` |
| O-3 | Deployment | Done | Web on Vercel (https://product-erp-zeta.vercel.app), API on Render from `render.yaml`; Docker Compose locally | Checked live: health, sign-in, CORS, board, status change with Undo, history |

## Added requirements (my own, for an ERP that SuDu would ship)

These are not in the brief. Each one exists because a production-order module in a multi-customer ERP fails without it.

| ID | Requirement | Why | Where | Proved by |
|---|---|---|---|---|
| A-1 | Tenant isolation | SuDu serves many manufacturers from one system | `tenantId` on every row, taken from the token, enforced in the repository ([ADR-0004](adr/0004-multi-tenant-from-day-one.md)) | Contract suite (tenant cases), `orders.e2e.test.ts` (cross-tenant 404), `agent.service.test.ts` |
| A-2 | No lost updates between two managers | Two planners editing one order is normal | Compare-and-set on `version` with `If-Match` ([ADR-0005](adr/0005-optimistic-locking-with-if-match.md)) | Contract suite: "exactly one of two concurrent updates wins" |
| A-3 | Audit trail of every change, person or assistant | Accountability when an AI acts | `order_events`, `GET /api/orders/:id/events`, History in the order panel | Contract suite, `OrderPanel.test.ts` |
| A-4 | Only legal lifecycle moves, everywhere | One rule set for API, buttons, drag and drop and assistant | `ORDER_TRANSITIONS` in `packages/contracts` | `transitions.test.ts`, `order-state-machine.test.ts`, `friendly.test.ts` (`canMove`) |
| A-5 | Progress numbers that stay right at any size | The board loads 100 orders; a tenant may have 100,000 | `GET /api/orders/summary`, counted in the database ([ADR-0008](adr/0008-server-side-summary.md)) | Contract suite (summary), `order.service.test.ts`, `orders.e2e.test.ts`, `orders.test.ts` |
| A-6 | Fit beside an existing ERP, not replace it | SuDu's customers already run one | `ErpIntegrationPort` and `LegacyErpAdapter` stub ([ADR-0007](adr/0007-erp-adapter-not-repository.md)) | `legacy-erp.adapter.test.ts` |
| A-7 | Show how much routine work the assistant takes | SuDu's goal is 80% automation; it needs a measure | `bySource` in the summary, "N% created by the assistant" on the board | `ProgressSummary.test.ts` |

## Known gaps

- PostgreSQL is tested in CI, but the demo, Docker and Render run SQLite, and no migrations are generated yet (the schema is applied with `prisma db push`). See [ADR-0010](adr/0010-sqlite-now-postgres-later.md).
- The hosted demo runs on free tiers: the API sleeps when idle and resets its data on restart.
- The browser tests (Playwright) use a mocked API, so they prove the UI, not the UI plus the real API together. Only Chromium is run.
- Order fields (product, quantity, due date) cannot be edited after creation; only status changes. The brief asks only for status updates.
