# Design: Production Order Dashboard

Status: **v2, implemented.** Where the build differs from this design, section 19 says so; the rest is as built.

## 1. Context

SuDu AI sells an AI-agent ERP for warehouses and manufacturers (WMS + MES). Customers already run an ERP and integrate with accounting systems such as SQL Accounting, AutoCount and SAP B1.

This repo delivers the Production Order Dashboard from the pre-task, and shows how that module would sit beside an existing system and become AI-native without a rewrite.

**Assumption (unverified):** SuDu's existing ERP is a running system we cannot change. We have not seen its internals, so integration is shown with a stubbed adapter and a contract test, not claimed as real.

## 2. Goals and non-goals

Goals
- Meet every functional requirement in the brief: list, create, update status, validation, responsive and accessible UI, Pinia state, tests, docs.
- Show senior-level structure: clear module boundaries, shared contracts, guarded state changes, an audit trail.
- Show AI as a first-class, governed part of the system (agent tools over the same service layer humans use).
- Run with one command, with no API keys required.

Non-goals (documented, not built)
- Inventory, production routing, reporting modules.
- Redis, queues, WebSockets, OpenTelemetry, Playwright E2E, Python AI service, real legacy-ERP integration.

## 3. Architecture

A modular monolith in a pnpm monorepo. Modules are designed with explicit boundaries to make future service extraction possible when operational or scaling requirements justify it. Folders and interfaces alone do not make a module independently deployable; see section 14 for what extraction would additionally require.

```
            ┌──────────────┐
            │  apps/web    │  Vue 3 + TS + Pinia + Tailwind
            └──────┬───────┘
                   │ HTTP (JSON, JWT)
            ┌──────▼───────────────────────────────────────┐
            │  apps/api   (NestJS on Fastify)              │
            │                                              │
            │  users ──► JWT guard + roles                 │
            │  orders ─► controller → service              │
            │              ├─► OrderRepository (port)      │
            │              │     └ PrismaOrderRepository   │
            │              └─► ErpIntegrationPort (port)   │
            │                    └ LegacyErpAdapter (stub) │
            │  agent  ─► tools ─► orders service (same rules as humans)
            └──────┬───────────────────────────────────────┘
                   │
            ┌──────▼──────┐        ┌────────────────────┐
            │ SQLite (dev)│        │ packages/contracts │ Zod schemas,
            │ PG (target) │        │ shared by web+api  │ types, tool schemas
            └─────────────┘        └────────────────────┘
```

Key rules
1. **Service layer owns business rules.** Controllers and the agent both call it. No path writes to the database around it.
2. **Contracts are the single source of truth.** Request/response/tool schemas are Zod, in `packages/contracts`, imported by web and api.
3. **Persistence and integration are different ports.** `OrderRepository` is how *we* store orders. `ErpIntegrationPort` is how we talk to an external system that may own its own order lifecycle, identifiers, validation and transaction semantics. They are deliberately not interchangeable: the legacy ERP is an integration boundary, not another database implementation (section 11).
4. **Tenant scoping is enforced at the repository boundary**, not left to callers (section 6).

## 4. Repository layout

```
apps/web                 Vue 3 dashboard
apps/api                 NestJS API (modules: orders, users, agent, legacy-erp)
packages/contracts       Shared Zod schemas and types
packages/config          Shared lint/ts config (placeholder)
infrastructure/docker    Dockerfiles, compose helpers
infrastructure/deployment  Render/Vercel notes
docs/                    This document, REQUIREMENTS, API, ADRs, AI-WORKFLOW
```

Target-only modules (README, not code): `inventory`, `production`, `reporting`, `apps/ai-service` (Python/FastAPI).

Internal layering of `apps/api/src/modules/orders` (dependencies point inward only: presentation → application → domain; infrastructure implements application ports):

```
orders/
├── domain/            order.entity.ts, order-state-machine.ts, priority.ts   (pure, no framework)
├── application/       order.service.ts
│   └── ports/         order.repository.ts, erp-integration.port.ts
├── infrastructure/    prisma-order.repository.ts, legacy-erp.adapter.ts
└── presentation/      order.controller.ts, DTO/Zod pipes
```

## 5. Build / stub / document

| Item | Decision |
|---|---|
| Orders API, state machine, audit table, validation, pagination | **Build** |
| Vue dashboard (list, create, status action, responsive, a11y) | **Build** |
| Pinia store for orders | **Build** (Pinia only; TanStack Query noted as next step) |
| JWT auth with roles (`manager`, `viewer`) | **Build** |
| Explainable priority scoring (pure function, tested) | **Build** |
| Multi-tenancy (`tenantId` everywhere, `UNIQUE(tenantId, code)`, isolation tests) | **Build** |
| Agent layer: propose then confirm, stale-proposal protection, tools over service | **Build**, TypeScript, mock model by default |
| Legacy ERP adapter behind `ErpIntegrationPort` | **Stub** + mapping/error tests |
| Prisma on SQLite | **Build**; Postgres is a documented migration project |
| Argon2id, short-lived JWT, login rate limit, explicit CORS | **Build** |
| Refresh rotation/revocation, OIDC | **Document** |
| Docker Compose (web + api) | **Build** |
| Deploy: Vercel (web), Render (api) | **Build if time allows** |
| Redis, BullMQ, Socket.IO, OTel, Playwright, Python service | **Document** |

## 6. Domain model

### Order

| Field | Type | Notes |
|---|---|---|
| `id` | UUID | Internal key, safe to generate on any node |
| `tenantId` | UUID | Owning customer. Set from the JWT, never from the request body. |
| `code` | string | Human-readable, e.g. `PO-000123`. `UNIQUE(tenantId, code)`. Generated from a per-tenant counter incremented atomically inside the creating transaction, so concurrent creates cannot collide. |
| `productName` | string | 1–120 chars, trimmed |
| `quantity` | integer | `> 0`, upper bound (e.g. 1,000,000) |
| `dueDate` | date (ISO `YYYY-MM-DD`) | Valid calendar date; must not be before today at creation |
| `status` | enum | `PENDING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `version` | integer | Optimistic locking |
| `createdAt`, `updatedAt` | timestamp | UTC |
| `createdBy` | user id | |
| `source` | enum | `MANUAL`, `AGENT`, `LEGACY_SYNC` (feeds the automation metric) |
| `externalRef` | string, nullable | Id in the legacy ERP, if mirrored |

Priority score is **derived**, not stored (see section 9).

### Tenancy

The system is **multi-tenant from day one**. Every business table carries `tenantId` (`orders`, `order_events`, `users`, `agent_proposals`, `order_counters`). The repository takes a `tenantId` on every call and always filters by it; an id from another tenant behaves as `404`. Unique constraints are composite (`UNIQUE(tenantId, code)`). The seed creates two tenants and the tests prove isolation (tenant A cannot read, update or confirm proposals against tenant B). Row-level security in PostgreSQL is the documented hardening step.

### Status state machine

```
PENDING ⇄ IN_PROGRESS → COMPLETED
   │           │
   └───────────┴──► CANCELLED
```

- Allowed: `PENDING→IN_PROGRESS`, `IN_PROGRESS→PENDING`, `IN_PROGRESS→COMPLETED`, `PENDING→CANCELLED`, `IN_PROGRESS→CANCELLED`.
- `COMPLETED` and `CANCELLED` are terminal.
- The brief's "toggle between Pending and In Progress" is the `⇄` edge. The UI shows only the transitions valid for the current state.
- An illegal transition returns `409 INVALID_TRANSITION`.

### Audit trail: `order_events`

Append-only. One row per change: `id`, `tenantId`, `orderId`, `type` (`CREATED`, `STATUS_CHANGED`), `fromStatus`, `toStatus`, `actorId`, `actorType` (`USER` or `AGENT`), `at`. Written in the same transaction as the order change.

### Users

`id`, `tenantId`, `email` (unique per tenant), `passwordHash` (Argon2id), `role` (`manager` | `viewer`). Seeded demo users; no signup.

## 7. API contract

Base path `/api`, JSON, JWT bearer (except login and health).

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/auth/login` | public | Email + password, returns access token |
| GET | `/orders` | viewer+ | List. Query: `status`, `q`, `page`, `pageSize` (max 100), `sort` |
| POST | `/orders` | manager | Create |
| PATCH | `/orders/:id` | manager | Change status. Body: `{ status }`, header `If-Match: <version>`. Enforced atomically: `UPDATE ... SET status, version = version + 1 WHERE id = ? AND tenantId = ? AND version = ?`; zero rows updated means `409 VERSION_CONFLICT`. The audit event is inserted in the same transaction. |
| GET | `/orders/summary` | viewer+ | Tenant-wide counts by status, source and due bucket (added during the build, see section 19) |
| GET | `/orders/:id/events` | viewer+ | Audit trail |
| POST | `/agent/propose` | manager | Natural-language request → proposed action (no write) |
| POST | `/agent/confirm` | manager | Execute a previously proposed action |
| GET | `/health` | public | Liveness |

List response: `{ data: Order[], page, pageSize, total }`. Each order includes `priority: { score, reasons[] }`.

Error shape (all errors):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [ { "path": "quantity", "message": "must be > 0" } ] } }
```

| HTTP | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/query fails Zod schema |
| 401 | `UNAUTHENTICATED` | Missing/invalid token |
| 403 | `FORBIDDEN` | Role not allowed |
| 404 | `NOT_FOUND` | Unknown order |
| 409 | `INVALID_TRANSITION` / `VERSION_CONFLICT` | State machine or stale `If-Match` |
| 429 | `RATE_LIMITED` | Too many login attempts |
| 500 | `INTERNAL` | Unexpected; details logged, not leaked |

## 8. Authentication and authorisation

Authentication (who are you) and authorization (what may you do) are separate concerns and are implemented separately.

**Authentication**

| Concern | Decision | Status |
|---|---|---|
| Password storage | Argon2id | Build |
| Access token | Short-lived JWT (about 15 min), carries `sub`, `tenantId`, `role` | Build |
| Brute force | Login rate limit per IP and per account, generic failure message | Build |
| CORS | Explicit allow-list of trusted origins from env; no wildcard | Build |
| Secrets | JWT secret from env; startup fails if missing outside dev | Build |
| Token storage in browser | Access token kept in memory only; refresh token in an `HttpOnly`, `Secure`, `SameSite` cookie | Document (demo may use in-memory access token with re-login) |
| Refresh | Rotation on every use, reuse detection, server-side revocation list | Document |
| SSO | OIDC for enterprise customers | Document |

**Authorization** is a server-side permission check in the service layer, driven by an explicit matrix, not by "is logged in":

| Action | viewer | manager |
|---|---|---|
| List / read orders and events | yes | yes |
| Create order | no | yes |
| Change order status | no | yes |
| Propose agent action | no | yes |
| Confirm agent action | no | yes, and only the actor who proposed it |

Every check also scopes by `tenantId` from the token. The UI hiding a button is a convenience, never the control. The agent acts with the **caller's** identity, role and tenant, never an elevated one.

## 9. Explainable priority scoring

A pure, deterministic, unit-tested function. It is **not AI or machine learning** and is not described as such; it is a transparent heuristic and the baseline an ML model would later have to beat. The AI-assisted part of the system is the agent layer (section 10).

```
urgency = clamp(1 - daysUntilDue / HORIZON_DAYS, 0, 1)   // overdue = 1
size    = clamp(quantity / QTY_CAP, 0, 1)
score   = round(100 * (0.6 * urgency + 0.4 * size))
```

`HORIZON_DAYS` and `QTY_CAP` are config constants. Returns `{ score, reasons[] }`, for example `["Due in 2 days", "Quantity 500 is high"]`, so a manager sees why. Completed and cancelled orders score 0.

## 10. Agent layer

Purpose: let a manager say "Create an order for 200 steel brackets due Friday", the way SuDu's own product works.

Flow
1. `POST /agent/propose` with free text.
2. A `ModelProvider` interface turns text into a **tool call**. Default `MockModelProvider` is deterministic and key-free. `LlmModelProvider` is optional behind an env var.
3. The tool call is validated against Zod tool schemas from `contracts`.
4. The API stores a **proposal** and returns it (structured action, human-readable summary, proposal id). **Nothing else is written.**
5. `POST /agent/confirm` executes it through the normal orders service. Events record `actorType: AGENT`.

Proposal record (table `agent_proposals`):

```ts
interface AgentProposal {
  id: string;
  tenantId: string;
  actorId: string;          // who proposed it
  action: 'create_order' | 'update_order_status';
  payload: unknown;         // validated against the tool's Zod schema
  resourceId?: string;      // order the action targets, if any
  resourceVersion?: number; // order version observed at proposal time
  expiresAt: Date;
  consumedAt?: Date;
}
```

On confirm, all of the following must hold, otherwise the request fails and nothing is written:

1. The proposal belongs to the caller's tenant and was proposed by the **same actor** (the id alone is never authorization).
2. Authorization is re-checked now against the current role, not the role at proposal time.
3. The proposal has not expired.
4. For updates, the order's current `version` equals `resourceVersion`. If another manager changed the order in between, confirm fails with `409 STALE_PROPOSAL` and the user is shown the new state and asked to re-propose.
5. Single use is enforced transactionally: `UPDATE agent_proposals SET consumedAt = now() WHERE id = ? AND consumedAt IS NULL AND expiresAt > now()` must affect exactly one row, in the same transaction as the order change. A double click or replay cannot execute twice.

Tools (v1): `create_order`, `update_order_status`, `list_orders`. Read tools run directly; write tools require confirm.

Guardrails
- Same service layer, same validation, same state machine, same role checks as humans.
- Model output is untrusted input: schema-validated, ids checked to exist, quantities bounded.
- Proposals expire (short TTL), are bound to actor, tenant and resource version, and are single-use (see above).
- Free text from future email/WhatsApp channels is a prompt-injection risk; this is why writes need confirmation and run with the caller's permissions.
- No direct database access from the agent module.

Metric: share of orders with `source = AGENT`, shown on the dashboard, to make "automate 80% of routine operations" concrete.

Language decision: TypeScript, in-process. It shares `contracts`, avoids a second runtime, and the work is I/O-bound. The tool schemas and propose/confirm interface are the extraction boundary for a future Python (RAG, ML) or Rust (hot-path) worker.

## 11. Adapting to an existing ERP

An existing ERP is an **external system with its own rules**, not a database we can swap in. It may have a different order lifecycle, different identifiers, stricter or different validation, different transaction semantics, and it may *own* production orders outright. So:

- **Two ports, two responsibilities.** `OrderRepository` persists our orders. `ErpIntegrationPort` (`fetchOrders`, `pushOrder`, `pushStatus`) is the boundary to the legacy system. The order service decides when each is used; neither pretends to be the other.
- **Anti-corruption layer:** `LegacyErpAdapter` translates in both directions: identifiers (our `id`/`code` ↔ legacy key, stored in `externalRef`), statuses (a mapping table, with unmapped legacy statuses surfaced rather than guessed), and validation errors (legacy rejections become our error codes). Our domain never imports legacy types.
- **System of record must be decided per capability.** Before any write-through, it must be explicit who owns an order. Until then we only read. This is an open question for SuDu, not something the code can settle.
- **Rollout (strangler fig):**
  1. *Shadow:* read-only mirror of legacy orders into the dashboard (`source = LEGACY_SYNC`). No writes to legacy.
  2. *Write-through:* new orders also pushed to legacy, behind a feature flag, only for capabilities where we are agreed to be the owner.
  3. *Cut over* per capability once parity is proven.
- **Consistency:** there is no distributed transaction across our database and the legacy ERP. We use an outbox table plus a retrying worker, idempotency keyed on our order `id`, and a reconciliation job that reports drift. Documented; the stub only demonstrates the interface.
- **Tests:** `OrderRepository` has a contract test suite (run against the Prisma implementation, and against an in-memory fake used by service tests). The adapter has its own tests for mapping and error translation, using fixtures. There is deliberately **no** shared "interchangeable" suite across the two.

## 12. Frontend design

- Vue 3 `<script setup>` + TypeScript, Vue Router, Pinia, Tailwind. shadcn-vue only if it costs no time.
- Structure: `modules/orders` (page, components, composables), `stores/orders`, `services/api` (typed client using `contracts`).
- Store state: items, paging, filters, `loading`, `error`. Actions for load/create/changeStatus. Status change is optimistic with rollback on error, and surfaces `409` clearly.
- Screens: login, dashboard (summary, filters, table, create form, agent box with confirm step).
- Accessibility: semantic table with captions and scoped headers, labelled form controls with `aria-describedby` for errors, `aria-live` region for load/result messages, visible focus, full keyboard use, status never conveyed by colour alone, native date input.
- Responsive: table collapses to cards on narrow widths.

## 13. Testing strategy

| Level | Tool | What |
|---|---|---|
| Unit (api) | Jest | State machine, priority score, validation rules, service rules with an in-memory repository fake |
| Integration (api) | Jest + Supertest | Endpoints against a temp SQLite db: create, validation errors, transition rules, `409`s, auth and roles |
| Repository contract | Jest | One suite for `OrderRepository`, run against the Prisma implementation and the in-memory fake |
| Concurrency | Jest | Parallel creates yield unique codes; two concurrent status updates with the same version, exactly one succeeds |
| Tenant isolation | Jest | Tenant A cannot read, update, list or confirm proposals belonging to tenant B |
| Auth | Jest + Supertest | Role matrix, expired/invalid token, login rate limit |
| Legacy adapter | Jest | Status/id mapping and error translation from fixtures |
| Agent | Jest | Propose never writes; confirm is single-use; wrong actor, expired, cross-tenant and stale-version proposals are rejected; bad model output rejected |
| Unit/component (web) | Vitest + Vue Test Utils | Order list renders; store actions, including rollback on failure |
| E2E | Playwright | Documented as next step |

Principle: test behaviour at the service/API boundary, keep business rules in pure functions that are cheap to test, and keep UI tests few.

## 14. Scalability path

Built-in now: pagination with a hard max, indexes led by `tenantId` (`tenantId+status`, `tenantId+dueDate`, `tenantId+createdAt`, unique `tenantId+code`), UUID ids, stateless API (JWT), a repository port, atomic optimistic locking, tenant scoping at the repository.

What extracting a module into its own service would additionally require (not provided by folders and interfaces alone): clear data ownership (its own schema, no cross-module joins), explicit versioned communication contracts, independent deployment and release pipeline, failure handling (timeouts, retries, circuit breaking), a distributed-consistency strategy (outbox, sagas, idempotency), and cross-service observability. The module boundaries here make that work possible; they do not do it.

Next steps, in order
1. Postgres: move the Prisma provider, but treat it as a migration project, not a setting. Generate real migrations (the schema is applied with `db push` today), review type differences (dates, decimals, case sensitivity, locking behaviour), then add connection pooling and keyset pagination. The full API suite already runs against Postgres in CI (ADR-0010); its first run found the case-sensitivity difference, which is now handled.
2. Redis cache for list/summary reads; ETag/conditional requests.
3. Event stream and queue (BullMQ → Kafka/NATS at scale) for sync, notifications, agent jobs.
4. Real-time updates over WebSocket/SSE.
5. Horizontal scaling behind a load balancer; read replicas.
6. Extract `orders` into its own service only when scaling or team-ownership needs justify it; the ports and `contracts` package are the starting seam, and the prerequisites above still apply. Extract `ai-service` (Python) for RAG/ML on the same terms.
7. OpenTelemetry tracing, structured logs, metrics and alerts.
8. Multi-tenancy hardening: PostgreSQL row-level security as defence in depth on top of repository scoping; per-tenant rate limits and quotas.

## 15. Deployment

This section describes a **demo** deployment. It is not a production design.

- Local: `docker compose up` (web + api; SQLite volume).
- Demo hosting: web on Vercel, api on Render. SQLite on Render's free tier is ephemeral, so the demo reseeds on start; this is stated plainly in the README. GitHub Pages can host only the static web build, not the API.

What a production ERP deployment would evaluate instead: containerised workloads on an orchestrated platform, managed PostgreSQL with automated backups, point-in-time recovery and tested restores, secrets management (not env files), automated and reviewed database migrations in the pipeline, CI/CD with environment promotion, monitoring and alerting (metrics, logs, traces), and private networking between the API and database (and to a customer's on-premise ERP where required).

## 16. Risks and open questions

| # | Item | Proposed handling |
|---|---|---|
| 1 | Scope: auth + agent + deploy + Docker in 4–6 h | Build in order: core → auth → priority/agent → Docker/deploy; cut from the end |
| 2 | NestJS boilerplate cost | Keep to the `orders`, `users`, `agent` modules; fall back to plain Fastify with the same folders if it slows us |
| 3 | SQLite ephemeral on free hosts | Reseed on start; document |
| 4 | LLM provider and key for the optional real model | Mock by default; ask the human before wiring a real key |
| 5 | Exact priority weights (0.6/0.4, horizon, cap) | Placeholders; documented as tunable assumptions |
| 6 | `dueDate` in the past at creation | Rejected; revisit if backfilling is needed |
| 7 | Legacy ERP shape and order ownership are unknown | Stub only; read-only first; ownership is an explicit open question for SuDu |
| 8 | Multi-tenancy adds work to every query and test | Accepted: cheaper now than retrofitting; if reviewers expect single-tenant, the README says tenancy is built-in but demoed with two seeded tenants |
| 9 | Refresh-token rotation not built | Documented with the production auth table; the demo uses short access tokens and re-login |
| 10 | SQLite → Postgres is a migration, not a flag | Stated in section 14; the API suite now runs against Postgres in CI, and it found one difference (case-sensitive search), now handled |

## 17. Deliverables checklist (from the brief)

Traced requirement by requirement, with the proving test for each, in [REQUIREMENTS.md](REQUIREMENTS.md).

- [x] Frontend: list, create, status update, responsive, accessible, Pinia
- [x] Backend: three endpoints, validation, error handling, DB
- [x] ≥ 2 backend tests; optional frontend test; testing strategy in README
- [x] README: setup, tech choices, architecture, scalability, assumptions
- [x] Stakeholder paragraph on automating 80% of routine operations
- [x] AI usage: [AI-WORKFLOW.md](AI-WORKFLOW.md)
- [x] Schema and seed data
- [x] Optional: JWT, explainable priority score
- [x] Optional: hosted deployment (web on Vercel, API on Render)

## 18. Revision notes

v2 incorporates a design review: separated persistence from ERP integration (`OrderRepository` vs `ErpIntegrationPort`) with explicit layering; reworded the service-extraction claim and listed its real prerequisites; expanded auth and split authentication from authorization; added stale-proposal protection and actor/tenant binding to the agent flow; moved multi-tenancy into the initial model; separated demo from production deployment and qualified the SQLite → Postgres move; renamed the priority score to "explainable priority scoring"; specified atomic code generation and atomic `If-Match` enforcement. Pinia remains the only client state layer until a need for TanStack Query is demonstrated.

## 19. Implementation notes (deviations from the design above)

These are the places where the code intentionally differs from, or sharpens, sections 1 to 18.

| Area | Design said | As built | Why |
|---|---|---|---|
| Proposal single-use (10) | Consume in the same transaction as the order change | **Claim first** with one conditional `UPDATE ... WHERE consumedAt IS NULL AND expiresAt > now AND actorId = ?`, then execute through the order service. The order write is itself a compare-and-set on `resourceVersion`. | Order and proposal writes are in different modules; claim-then-execute still makes double execution impossible. The cost: if execution fails after the claim (for example a stale version), the proposal is spent and the user re-asks. A failed attempt is never silently retried. |
| Users (6) | `email` unique per tenant | `email` unique globally in the demo | Login takes only email and password, so there is no tenant picker. A real product would add a tenant slug or SSO. |
| Missing `If-Match` (7) | Not specified | `400 VALIDATION_ERROR` | Simple and explicit; `428 Precondition Required` is the stricter alternative. |
| Priority sort (9, 14) | Derived, not stored | `sort=priority` scores up to 5,000 rows in memory, then paginates | Fine for the demo; must be materialised (stored, indexed column) for large tenants. Listed as scalability step 3 in the README. |
| Agent confirm role check (8) | Re-check authorisation at confirm | Re-checked against the role in the **current token** (up to 15 minutes old) | No server-side session store yet; refresh/revocation would tighten this. |
| Login throttle (8) | Rate limit per IP and per account | Per-IP via `@fastify/rate-limit`; per-account lockout in process memory | Single instance in the demo; both move to Redis for multiple instances. |
| Token storage (8) | In memory; refresh cookie documented | In memory only; no refresh tokens | Scope. Re-login after 15 minutes or reload. |
| Code generation (6) | Per-tenant counter incremented atomically | `order_counters` upsert-increment inside the creating transaction | As designed; verified by a 20-way concurrent-create test. |
| SQLite concurrency | Not discussed | Prisma pool limited to one connection (`connection_limit=1` in tests; set the same in `DATABASE_URL` for heavier local use) | Several connections caused lock timeouts under concurrent writes. |
| Assistant provider (10) | `LlmModelProvider` optional | Only the deterministic `MockModelProvider` is built | No API key or LLM claims in the demo; the `ModelProvider` interface is the plug-in point. |
| Web client structure (12) | `services/api` typed client | `services/http.ts` (fetch wrapper, `ApiError`) and `services/api.ts` | As designed. |
| Frontend UI kit (12) | shadcn-vue only if free | Not used; Tailwind only | No time benefit. |
| Dashboard summary (10, 12) | "Summary" screen; agent share "shown on the dashboard" | `GET /orders/summary`: indexed counts by status, source and due bucket, computed in the repository. The board's progress strip and "N% created by the assistant" read it | The first UI version counted the loaded page in the browser, which is wrong past 100 orders ([ADR-0008](adr/0008-server-side-summary.md)) |
| Auth guard location (3) | Not specified | `AuthGuard` lives in `modules/users`; `common` imports no module | Removed a `common` ↔ `users` import cycle |
| Frontend (12) | Table with create form and agent box | Board (To do / Doing / Done) with drag and drop, a detail panel with history, Undo toasts, a progress strip; the table remains as the List view | "Easy to use, not a standard ERP". The brief is in [UI.md](../UI.md); drag and drop follows the lifecycle ([ADR-0009](adr/0009-board-follows-the-lifecycle.md)) |
