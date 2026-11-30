# Production Order Dashboard

[![CI](https://github.com/arehh04/dashboard-ordering/actions/workflows/ci.yml/badge.svg)](https://github.com/arehh04/dashboard-ordering/actions/workflows/ci.yml)

A production-order module for an AI-native ERP. Planners see every order on a board (To do, Doing, Done), drag cards to move them, click one for details and history, and can simply tell the assistant what they need, with a confirm step before anything changes. Vue 3 and Pinia on the front, NestJS and Prisma behind, one set of shared Zod contracts in between.

Built as the SuDu AI senior full-stack pre-task.

**Live demo:** [product-erp-zeta.vercel.app](https://product-erp-zeta.vercel.app) (sign in as `manager@acme.test` / `Passw0rd!demo`). API: [dashboard-ordering-api.onrender.com/api/health](https://dashboard-ordering-api.onrender.com/api/health). Hosted on free tiers: the first request after a quiet spell can take about a minute while the API wakes, and demo data resets on restart. Locally: `docker compose up --build`.

![The order board: assistant, progress strip, and the detail panel](docs/screenshots/order-panel.png)

## Reviewer guide

Where to find the evidence for each of SuDu's criteria:

| Criterion | Start here | Key evidence |
|---|---|---|
| 1. Code quality | [Code quality](#2-code-quality) | Layered modules with one-way imports, ports and adapters, one shared contracts package, no duplicated rules |
| 2. Functionality | [Functionality](#1-functionality) | List, create, update status (button, drag and drop, panel, assistant); every requirement traced to a test in [REQUIREMENTS.md](docs/REQUIREMENTS.md) |
| 3. Scalability | [Scalability](#3-scalability) | Tenant-led indexes, paging caps, compare-and-set locking, database-side summary ([ADR-0008](docs/adr/0008-server-side-summary.md)), extraction path |
| 4. Testing | [Testing](#4-testing) | **245 unit and API tests** (contracts 19, API 136, web 90) plus **25 browser tests** (Playwright, with screenshots) that run in [CI](.github/workflows/ci.yml) on every push. A repository contract suite runs against both the fake and real SQLite; concurrency and tenant-isolation tests |
| 5. Documentation | [Documentation map](#5-documentation-map) | Stakeholder paragraph, [API.md](docs/API.md), [UI.md](UI.md), [DESIGN.md](docs/DESIGN.md), diagrams, [AI-WORKFLOW.md](docs/AI-WORKFLOW.md) |
| 6. Leadership and ownership | [Decisions](#6-decisions-and-ownership) | 10 [decision records](docs/adr/README.md) with rejected alternatives, a design review that changed the plan, open questions for SuDu |
| 7. Bonus | [Bonus features](#7-bonus-features) | Live deployment (Vercel + Render), JWT auth with roles, an AI assistant with propose then confirm, explainable priority, multi-tenancy, audit trail, ERP adapter, Docker |

## Quick start

Demo accounts (seeded; password for all: `Passw0rd!demo`):

| Email | Role | Can do |
|---|---|---|
| `manager@acme.test` | manager | everything |
| `viewer@acme.test` | viewer | read only |
| `manager@borealis.test` | manager (another company) | sees none of Acme's orders |

**Option A: Docker (one command).**

```bash
docker compose up --build
```

Open http://localhost:8080. The API creates and seeds its database on first start. `docker compose down -v` resets it.

**Option B: local development** (Node 20+, pnpm).

```bash
pnpm install
cp .env.example apps/api/.env
pnpm --filter @dashboard/contracts build
cd apps/api && npx prisma generate && npx prisma db push && npx ts-node prisma/seed.ts && cd ../..
pnpm dev        # API on :3000, web on :5173 (web proxies /api)
```

**Tests:** `pnpm test` (unit and API) and `pnpm e2e` (browser; first time only: `pnpm --filter @dashboard/e2e browsers`).

## For stakeholders: automating 80% of routine work

Most of a production planner's day is routine: re-typing orders from emails and chat messages, working out which job matters most, and updating statuses so everyone sees the same picture. This module turns those chores into software work. A manager can simply say what they need ("create an order for 200 brackets due Friday") and the system prepares it for a one-click confirmation instead of someone filling in forms. Every order carries a plain-language priority ("due in 2 days, large quantity"), so the team stops debating what to run next, and the board shows at a glance what is late, what is due soon, and how much is done. Status changes are checked against the real order lifecycle, so mistakes are caught before they reach the shop floor. People stay in control: nothing the assistant proposes happens until a person approves it, and every change is recorded with who or what made it. The board also shows how many orders the assistant created, so progress toward the 80% goal is measured, not guessed. As more routine steps (inbound email and WhatsApp orders, scheduling, stock checks) are handled the same way, the planner's time moves from data entry to decisions.

## 1. Functionality

| Requirement | How it works |
|---|---|
| **List orders** (ID, product, quantity, status, due date) | A board with To do, Doing and Done columns, one card per order with an Urgent / Soon / Normal label and a plain due line ("Due tomorrow", "2 days overdue"). A List view keeps the full table, filters, sort and paging. Search by product or order ID. |
| **Create an order** (product, numeric quantity, date picker) | "+ New order" opens a dialog with the form (native date input, inline errors), or type the request to the assistant. |
| **Update status** | One obvious button per card (Start, Mark done), drag and drop between columns, the "Where is it?" steps in the detail panel, or the assistant. Only legal moves are offered; Cancel always asks first; a toast offers Undo where the lifecycle allows it. |
| **Order details** | Click a card: due date, quantity, why it is urgent, and the real history from the audit trail ("Moved to Doing by the assistant"). |
| **Progress** | A ring (percent done), a stacked To do / Doing / Done bar, due chips (overdue, due today, due soon, on track) and the share of orders the assistant created, all computed by the server for the whole tenant. |
| **Responsive and accessible** | Columns reflow to one; the panel becomes a full-screen sheet on phones. Labelled controls, `aria-live` messages, focus management, Escape to close, status never shown by colour alone, button alternatives for every drag. |

| Board on a phone | The assistant's confirm step |
|---|---|
| <img src="docs/screenshots/phone.png" width="260" alt="Board on a phone"> | <img src="docs/screenshots/assistant-proposal.png" width="520" alt="Assistant proposal with Confirm and Not now"> |

The order lifecycle, enforced in one place (`ORDER_TRANSITIONS` in `packages/contracts`) for the API, every UI control and the assistant:

```mermaid
stateDiagram-v2
    [*] --> PENDING: create
    PENDING --> IN_PROGRESS: start
    IN_PROGRESS --> PENDING: move back
    IN_PROGRESS --> COMPLETED: mark done
    PENDING --> CANCELLED: cancel
    IN_PROGRESS --> CANCELLED: cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
```

*Any other move returns `409 INVALID_TRANSITION`, and the board will not offer it as a drop target.*

Full traceability, requirement by requirement, with the test that proves each one: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## 2. Code quality

A modular monolith in a pnpm monorepo ([ADR-0001](docs/adr/0001-modular-monolith.md)).

```
apps/web            Vue 3, TypeScript, Pinia, Tailwind
   │  JSON over HTTPS, Bearer token
   ▼
apps/api            NestJS on Fastify
   presentation     controllers: parse with shared Zod schemas, call a service
   application      OrderService, AgentService, AuthService: rules and permission checks
   domain           state machine, priority scoring (pure functions, no framework)
   infrastructure   Prisma repositories; legacy ERP adapter (stub)
   ▼
SQLite (demo)  →  PostgreSQL (target)

packages/contracts  Zod schemas, DTO types, status transitions: imported by web and api
```

![How a request moves through the system](docs/diagrams/animated/request-flow.svg)

**Principles, as they show up in the code:**

| Principle | Where |
|---|---|
| Single responsibility | Controllers only parse and delegate; `OrderService` owns rules; `domain/` is pure functions; Vue pages compose small components (`OrderCard`, `OrderBoard`, `OrderPanel`, `ProgressSummary`) with logic in tested modules (`friendly.ts`, `boardActions.ts`). |
| Dependency inversion | `OrderService` depends on the `OrderRepository` port, not Prisma. The same contract test suite runs against the Prisma implementation and an in-memory fake. |
| Open for extension | `ModelProvider` lets an LLM replace the mock assistant without touching the service; `ErpIntegrationPort` takes a real ERP adapter ([ADR-0007](docs/adr/0007-erp-adapter-not-repository.md)). |
| DRY | One definition of "valid order" and one lifecycle table, shared by browser, API and assistant ([ADR-0002](docs/adr/0002-shared-zod-contracts.md)). Urgency and due-date styling live in one place for card and panel. |
| One-way dependencies | `common` imports no module; modules import `common` and `contracts`. The one cycle found was removed. |

![Module dependency graph](docs/diagrams/animated/dependency-graph.svg)

Strict TypeScript throughout, `vue-tsc` on the web app, one error shape for every API error, and theme tokens instead of raw colours ([UI.md](UI.md)).

## 3. Scalability

**Built in now**

- **Indexes led by `tenantId`** (`+status`, `+dueDate`, `+createdAt`, unique `+code`), so every query is scoped and indexed.
- **Hard paging cap** (100 per page) with totals.
- **Database-side aggregation.** The board's progress numbers come from `GET /api/orders/summary`: six indexed `COUNT` / `GROUP BY` queries whose cost does not grow with page size, instead of counting rows in the browser ([ADR-0008](docs/adr/0008-server-side-summary.md)).
- **Stateless API** (JWT), so instances can be added behind a load balancer.
- **No lost updates** under concurrency: compare-and-set on `version` ([ADR-0005](docs/adr/0005-optimistic-locking-with-if-match.md)), and per-tenant order codes from an atomic counter. Both are proved by tests with parallel requests.
- **Multi-tenant from day one** ([ADR-0004](docs/adr/0004-multi-tenant-from-day-one.md)).
- **Ports at the seams** (`OrderRepository`, `ErpIntegrationPort`, `ModelProvider`), so storage, the ERP and the model can change independently.

**Next, in order, for thousands of orders and many tenants**

1. **PostgreSQL** as a migration project, not a setting ([ADR-0010](docs/adr/0010-sqlite-now-postgres-later.md)): regenerate migrations, run the full suite against Postgres in CI, then pooling and keyset pagination.
2. **Materialise priority** as a stored, indexed column. Today `sort=priority` scores up to 5,000 rows in memory.
3. **Redis** for summary and list caching, and shared rate-limit state (per instance today).
4. **Board paging per column** past 100 orders (the summary is already correct at any size).
5. **Queue and outbox** (BullMQ, later Kafka or NATS) for ERP sync, notifications and assistant jobs; **SSE or WebSocket** for live board updates.
6. **Extract a service only when justified.** Folders do not make a service. Extraction would need its own data, versioned contracts, an independent pipeline, timeouts and retries, an outbox for consistency, and tracing. The ports and `packages/contracts` are the seam.
7. **Observability** (OpenTelemetry, structured logs, metrics) and **row-level security** in PostgreSQL.

```mermaid
flowchart LR
    subgraph Demo["Demo (this repo)"]
        W1[Web] --> A1[API]
        A1 --> S[(SQLite)]
        A1 -.stub.-> L1[LegacyErpAdapter]
    end
    subgraph Prod["Production target"]
        W2[Web on CDN] --> LB[Load balancer]
        LB --> A2[API replicas]
        A2 --> PG[(Managed PostgreSQL)]
        A2 --> R[(Redis)]
        A2 --> Q[Queue and workers]
        Q --> L2[ERP adapter] --> ERP[(Customer ERP)]
    end
    Demo ==>|"same API contract; swap DB, host, adapter"| Prod
```

## 4. Testing

**245 unit and API tests plus 25 browser tests, all passing:** contracts 19, API 136, web 90 (`pnpm test`), and 25 Playwright tests (`pnpm e2e`).

The strategy: keep business rules in pure functions and test them exhaustively; test services against an in-memory repository; prove the real repository against **the same contract suite**; test the HTTP surface end to end against a real temporary SQLite database; keep UI tests about behaviour a person would notice.

| Level | What it proves |
|---|---|
| Domain | Every allowed and forbidden status move; priority scoring, including overdue and closed orders |
| Service (in-memory repository) | Creation rules, permissions, tenant scoping, paging, priority sort, summary from the clock date |
| Repository contract (fake **and** SQLite) | Per-tenant codes; **unique codes under 20 concurrent creates**; **exactly one of two concurrent updates wins**; tenant isolation; summary counts by status, source and due bucket |
| Auth | Argon2id, token claims, generic failure message, lockout and recovery, tampered and expired tokens |
| HTTP end to end | Roles, validation details, `If-Match` and 409s, cross-tenant 404s, CORS allow-list, login rate limit, error shape, `/orders/summary` routing and scoping |
| Assistant | Propose never writes; confirm is single-use (also under concurrent confirms); wrong person, wrong tenant, expired and stale proposals refused; untrusted model output rejected |
| Legacy adapter | Status and identifier mapping, rejection of unmappable rows, error translation |
| Web | Store (load, optimistic update, rollback, conflict refresh, summary refresh and failure), board drag and drop (legal drops only, drop hints, viewers), card, detail panel (history wording, steps, Escape), Undo and cancel-confirm logic, progress strip (text alternative), form ARIA wiring, assistant confirm step |
| Browser (Playwright, mocked API) | Real Chromium driving the real Vue app: sign in and out, viewer is read-only, board and progress numbers, Start and Undo (with the `If-Match` version sent), real mouse drag and drop (legal and blocked), cancel confirm, a 409 rolling the card back, detail panel and history, create-order validation, the assistant's propose then confirm, and the phone layout at 390px |

**Browser tests.** They live in [`apps/e2e`](apps/e2e). The API is replaced by [`support/mock-api.ts`](apps/e2e/support/mock-api.ts), a small if/else stand-in with five orders in memory, so the tests need no database or server, run in about 20 seconds, and can force failures (a 409, a validation error) on demand. The mock is not a second copy of the business rules (those are proved by the API's own tests); it only mirrors the lifecycle the UI already follows, and a test fails if the page calls an endpoint the mock does not know. Each test saves numbered screenshots of its steps to `apps/e2e/screenshots/`, and failures keep a trace and video; both are uploaded as the `e2e-report` artifact on every CI run, so a reviewer can look without running anything.

**CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): two jobs on every push to `main` and every pull request. `checks` installs from the lockfile, builds everything (contracts, Prisma client, API type check and build, web type check and build) and runs `pnpm test`. `e2e` installs Chromium and runs `pnpm e2e`.

Work was test-first: a failing test, watched to fail, then the smallest change. Bugs caught that way before reaching a browser include a crash on number inputs, rate-limit errors reported as 500, and a progress strip that would have been wrong for tenants with more than 100 orders. The browser suite then found one that unit tests could not: after pressing Mark done in the detail panel, the focused button disappears and Escape stopped closing the panel. It was fixed with a unit test first, and the listener now sits on the document.

**Not covered:** the browser tests run against the mock API, not the real one (the real API is covered by its own HTTP tests, and the live site was checked by hand after deploying, see [Deployment](#deployment)); there is no Firefox or Safari run, no load test, and no automated accessibility audit.

## 5. Documentation map

| Document | For | What it holds |
|---|---|---|
| This README | Reviewers, stakeholders | Overview, how to run, evidence per criterion |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Reviewers, developers, AI | Every requirement, where it is built, the test that proves it |
| [docs/API.md](docs/API.md) | Frontend and integration developers | Endpoints, examples, errors, curl |
| [UI.md](UI.md) | Designers, frontend, AI | The UI and UX brief: layout, colour tokens, wording, accessibility rules |
| [docs/DESIGN.md](docs/DESIGN.md) | Architects | Architecture, auth model, agent design, ERP adaptation, risks |
| [docs/adr/](docs/adr/README.md) | Everyone who changes the code | Ten decisions with context, alternatives and when to revisit |
| [docs/diagrams/](docs/diagrams) | Everyone | Request flow, assistant sequence, lifecycle, data model, dependency graph (animated SVG plus editable HTML) |
| [AGENTS.md](AGENTS.md) | AI assistants | Sources of truth, commands, rules, when to stop and ask |
| [docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md) | Reviewers | How AI was used, the human decisions, and where the AI was wrong |

The assistant's propose-then-confirm sequence, including the stale-proposal guard:

![Assistant propose and confirm sequence](docs/diagrams/animated/assistant-propose-confirm.svg)

## 6. Decisions and ownership

The decisions that shape this codebase are written down with what was rejected and when to revisit them ([all ADRs](docs/adr/README.md)):

| ADR | Decision | The trade-off I accepted |
|---|---|---|
| [0001](docs/adr/0001-modular-monolith.md) | Modular monolith, not microservices | Boundaries enforced by review, not the network, until a module earns extraction |
| [0002](docs/adr/0002-shared-zod-contracts.md) | Shared Zod contracts | A shared package to version, in exchange for zero drift |
| [0003](docs/adr/0003-assistant-propose-then-confirm.md) | The assistant proposes, a person confirms | One extra click per action, in exchange for no unreviewed AI writes |
| [0004](docs/adr/0004-multi-tenant-from-day-one.md) | Multi-tenant from day one | More work in every query and test now, instead of a retrofit later |
| [0005](docs/adr/0005-optimistic-locking-with-if-match.md) | Optimistic locking with `If-Match` | Clients handle a 409, in exchange for no silent overwrites |
| [0006](docs/adr/0006-explainable-priority-not-ml.md) | Explainable heuristic, not ML | Less clever, fully trusted; the baseline a model must beat |
| [0007](docs/adr/0007-erp-adapter-not-repository.md) | The ERP is an integration port | More code than a "swap the repository" story, but honest about who owns an order |
| [0008](docs/adr/0008-server-side-summary.md) | Progress counted in the database | One more endpoint, in exchange for numbers that stay right at any size |
| [0009](docs/adr/0009-board-follows-the-lifecycle.md) | The board follows the lifecycle | No Undo after Done, because Done is final |
| [0010](docs/adr/0010-sqlite-now-postgres-later.md) | SQLite for the demo | Single writer; Postgres is a planned migration |

**The design was reviewed before code.** DESIGN.md v1 treated the legacy ERP as another repository, added tenancy late, and allowed stale assistant proposals. My review changed all three, and each now has tests ([DESIGN.md §18](docs/DESIGN.md#18-revision-notes)).

**Open questions I would take to SuDu**

1. For each capability, who owns a production order: this module or the customer's ERP? Write-through waits on that answer.
2. Should a Done order ever reopen? Today it is final, by design.
3. Which inbound channels matter first (email, WhatsApp) for the assistant, and what approval rules apply per customer?
4. What priority weights match how SuDu's planners actually decide?

## 7. Bonus features

- **Authentication and roles.** Argon2id passwords, 15-minute JWTs kept in memory only, per-IP and per-account login throttling, a server-side permission matrix (`manager`, `viewer`).
- **AI assistant** (SuDu's core idea, in miniature). "Create an order for 200 steel brackets due Friday" or "start PO-000002" becomes a validated tool call, shown as "I'm about to…", and runs only after Confirm, through the same service, rules and permissions as a person. Proposals are bound to person, tenant and order version, expire in 5 minutes, and work once. The model is a deterministic mock so no API key is needed; `ModelProvider` is the plug-in point for an LLM.
- **Explainable priority** with reasons in words, shown as Urgent / Soon / Normal.
- **Automation measure.** Orders record their source (`MANUAL`, `AGENT`, `LEGACY_SYNC`), and the board shows the share created by the assistant.
- **Audit trail** of every change, by person or assistant, shown as History in the order panel.
- **Legacy ERP adapter** (anti-corruption layer, stub with tests) and a strangler-fig rollout plan.
- **Live deployment.** Web on Vercel, API on Render from `render.yaml` (Blueprint, so settings live in the repo), plus Docker Compose for a one-command local run.

## Technical choices

| Choice | Why |
|---|---|
| Vue 3, TypeScript, Pinia | Required stack. `<script setup>`; Pinia is the only client state layer. |
| Tailwind CSS v4 with theme tokens | Consistent styling; a theme is one block of tokens ([UI.md](UI.md)). |
| NestJS 11 on Fastify | Modules, DI and guards fit a modular monolith; Fastify for lower overhead. Nest 12 is ESM-only and did not fit the toolchain. |
| Zod in `packages/contracts` | One definition of valid, for browser, API and assistant tools. |
| Prisma on SQLite | Zero-setup demo with real SQL and constraints; Postgres is the target. |
| Argon2id, `@nestjs/jwt`, `@fastify/rate-limit`, `@fastify/cors` | Current password hashing, short-lived tokens, login limits, an explicit origin allow-list. |
| Jest (API), Vitest and Vue Test Utils (web) | Fast unit and integration tests; real-database tests for the repository. |
| Playwright (`apps/e2e`) | Real-browser tests of the flows a person uses, with screenshots; a mocked API keeps them fast and repeatable. |
| GitHub Actions | Type check, build, all tests and the browser suite on every push. |
| pnpm workspaces, Docker Compose | Shared contracts without publishing; the same environment for every reviewer. |

## Assumptions and known limitations

- **SuDu's real ERP is unknown here.** The adapter uses an invented row shape to show the pattern; integration starts read-only.
- **Users belong to one tenant.** Emails are globally unique in the demo, so login needs no tenant picker.
- **Two roles only.** No signup, password reset or refresh tokens (documented, not built); re-login after 15 minutes or a reload.
- **Order data is deliberately small:** free-text product, whole-number quantity up to 1,000,000, a due date that cannot be in the past. Only status can be changed after creation.
- **The assistant's model is a deterministic mock** that understands a small set of phrasings. No claim is made about LLM accuracy.
- **The priority score is a heuristic;** its weights are assumptions.
- **The board loads up to 100 orders;** the progress numbers cover all of them.
- **Seed passwords and the Compose default `JWT_SECRET` are for local demos only.**

## Deployment

| Part | Where | Config |
|---|---|---|
| Web | Vercel: [product-erp-zeta.vercel.app](https://product-erp-zeta.vercel.app) | Project root `apps/web`, `apps/web/vercel.json`; `VITE_API_URL` points at the API |
| API | Render: [dashboard-ordering-api.onrender.com](https://dashboard-ordering-api.onrender.com/api/health) | [`render.yaml`](render.yaml) Blueprint (Docker, free plan, generated `JWT_SECRET`, `CORS_ORIGINS` set to the web origin) |
| Local | Docker Compose | `docker compose up --build`, web on :8080, nginx proxies `/api` |

Verified after deploying: health check, sign-in from the live site, CORS limited to the web origin (other origins are refused), board and summary loading, a status change with Undo, and the order history, with no browser console errors.

This is a demo topology. The free API instance sleeps when idle and its SQLite file is ephemeral, so the demo reseeds on every start. A production ERP deployment would add an orchestrated container platform, managed PostgreSQL with tested backups, a secrets manager, migrations in CI/CD, monitoring and alerting, and private networking to the customer's ERP ([DESIGN.md §15](docs/DESIGN.md#15-deployment)).

## Project layout

```
apps/web                 Vue 3 dashboard (modules/orders, stores, services)
apps/api                 NestJS API (modules: orders, users, agent, legacy-erp)
  prisma/                schema and seed
  test/                  end-to-end tests, repository contract suite, test doubles
apps/e2e                 Playwright browser tests, mock API, screenshots (generated)
packages/contracts       Shared Zod schemas, types and the order lifecycle
.github/workflows        CI: build, tests, browser tests
docs/                    REQUIREMENTS, API, DESIGN, ADRs, AI-WORKFLOW, diagrams, screenshots
UI.md                    UI and UX brief
AGENTS.md, CLAUDE.md     Rules for AI coding assistants
infrastructure/          Dockerfiles, nginx config, deployment notes
docker-compose.yml       One-command local run
render.yaml              API hosting (Render Blueprint)
```

## AI usage

Built with Claude Code under my direction, spec first and test first. The assistant wrote most of the code; I made the architecture and product decisions, reviewed the design before any code was written and changed it, chose between options (including the UI theme, from a mockup of three), checked results in the running app, and approved every commit.

The method is set out in **[docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md)**: the spec files the assistant works from ([AGENTS.md](AGENTS.md), [REQUIREMENTS.md](docs/REQUIREMENTS.md), [API.md](docs/API.md), [UI.md](UI.md), the ADRs), the human gates, the decisions I made and why, and every place the AI was wrong and how it was caught.
