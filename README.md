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
| 4. Testing | [Testing](#4-testing) | **251 unit and API tests** (contracts 19, API 142, web 90) plus **25 browser tests** (Playwright, with screenshots) that run in [CI](.github/workflows/ci.yml) on every push. A repository contract suite runs against both the fake and real SQLite; concurrency and tenant-isolation tests |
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

1. **PostgreSQL** as a migration project, not a setting ([ADR-0010](docs/adr/0010-sqlite-now-postgres-later.md)): generate real migrations (the schema is applied with `db push` today), then pooling and keyset pagination. The full API suite already runs against PostgreSQL in CI; its first run found one difference (text search was case-sensitive), now handled.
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

**251 unit and API tests plus 25 browser tests, all passing:** contracts 19, API 142, web 90 (`pnpm test`), and 25 Playwright tests (`pnpm e2e`).

The strategy: keep business rules in pure functions and test them exhaustively; test services against an in-memory repository; prove the real repository against **the same contract suite**; test the HTTP surface end to end against a real temporary SQLite database; keep UI tests about behaviour a person would notice.

| Level | What it proves |
|---|---|
| Domain | Every allowed and forbidden status move; priority scoring, including overdue and closed orders |
| Service (in-memory repository) | Creation rules, permissions, tenant scoping, paging, priority sort, summary from the clock date |
| Repository contract (fake, SQLite **and** PostgreSQL in CI) | Per-tenant codes; **unique codes under 20 concurrent creates**; **exactly one of two concurrent updates wins**; tenant isolation; summary counts by status, source and due bucket |
| Auth | Argon2id, token claims, generic failure message, lockout and recovery, tampered and expired tokens |
| HTTP end to end | Roles, validation details, `If-Match` and 409s, cross-tenant 404s, CORS allow-list, login rate limit, error shape, `/orders/summary` routing and scoping |
| Assistant | Propose never writes; confirm is single-use (also under concurrent confirms); wrong person, wrong tenant, expired and stale proposals refused; untrusted model output rejected |
| Legacy adapter | Status and identifier mapping, rejection of unmappable rows, error translation |
| Web | Store (load, optimistic update, rollback, conflict refresh, summary refresh and failure), board drag and drop (legal drops only, drop hints, viewers), card, detail panel (history wording, steps, Escape), Undo and cancel-confirm logic, progress strip (text alternative), form ARIA wiring, assistant confirm step |
| Browser (Playwright, mocked API) | Real Chromium driving the real Vue app: sign in and out, viewer is read-only, board and progress numbers, Start and Undo (with the `If-Match` version sent), real mouse drag and drop (legal and blocked), cancel confirm, a 409 rolling the card back, detail panel and history, create-order validation, the assistant's propose then confirm, and the phone layout at 390px |

**Browser tests.** They live in [`apps/e2e`](apps/e2e). The API is replaced by [`support/mock-api.ts`](apps/e2e/support/mock-api.ts), a small if/else stand-in with five orders in memory, so the tests need no database or server, run in about 20 seconds, and can force failures (a 409, a validation error) on demand. The mock is not a second copy of the business rules (those are proved by the API's own tests); it only mirrors the lifecycle the UI already follows, and a test fails if the page calls an endpoint the mock does not know. Each test saves numbered screenshots of its steps to `apps/e2e/screenshots/`, and failures keep a trace and video; both are uploaded as the `e2e-report` artifact on every CI run, so a reviewer can look without running anything.

**CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): three jobs on every push to `main` and every pull request. `checks` installs from the lockfile, builds everything (contracts, Prisma client, API type check and build, web type check and build) and runs `pnpm test`. `api-postgres` starts a PostgreSQL 16 service and runs the same API suite against it, including the repository contract and the concurrency tests (locally: `TEST_POSTGRES_URL=postgresql://... pnpm --filter @dashboard/api test:postgres`). `e2e` installs Chromium and runs `pnpm e2e`.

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
| GitHub Actions | Type check, build, all tests, the API suite on PostgreSQL, and the browser suite on every push. |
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

## AI Usage Log

Built with Claude Code under my direction, spec first and test first.

**Who did what.**

- **Backend: my design, written by AI.** The design is mine: the stack and architecture, the lifecycle and concurrency rules, auth and tenancy, and the guarantees on the assistant. I reviewed the design document before any code existed and changed it. Claude Code drafted that document and wrote the backend code and tests to it.
- **Frontend: AI's mockup, my decisions.** The ideas are mine: the board, the detail panel, the assistant bar, the wording, the three mockup themes. My part deciding the best for me. I set the goal ("easy to use, not a standard ERP"), chose between the options, rejected what did not fit, checked the result in the running app, and approved every commit.

The method is set out in **[docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md)**: the spec files the assistant works from ([AGENTS.md](AGENTS.md), [REQUIREMENTS.md](docs/REQUIREMENTS.md), [API.md](docs/API.md), [UI.md](UI.md), the ADRs), the human gates, the decisions I made and why, and every place the AI was wrong and how it was caught.

Seven moments from the build follow, in order. **The prompts are tidied for readability: each keeps what I actually asked, in clearer words.** **The responses are Claude's raw output, unedited and in full.** They are collapsed so this page stays short; open one to read it.

### 1. Direction: what a real ERP looks like and where AI belongs

**Area:** Both (sets the direction for backend and frontend) (Sonnet 5.5 High)

**Prompt**
> Read the SuDu assessment and tell me what it really asks for. Research what a proper ERP and MES looks like, how AI sits inside an ERP (bolted on versus AI-native), and what the main risks are. Finish with a recommended direction, moving from a traditional build to an AI-driven one.

<details>
<summary>Full response from Claude (raw) · Claude's first reply to this prompt</summary>

````text
# The assessment, what a real ERP looks like, and where we should take it

## 1. What the assessment asks for

It is a small ERP module: a Production Order Dashboard.

| Layer | Required |
|---|---|
| Frontend | Vue 3 with Pinia. A list of orders, a create form, a status toggle, responsive, accessible. |
| Backend | Express with three endpoints (`GET`/`POST`/`PATCH /api/orders`), validation, error handling, and SQLite. |
| Tests | At least 2 backend unit tests, and optionally 1 frontend test. |
| Docs | README, architecture, scalability and microservices story, assumptions, a stakeholder paragraph on "automate 80% of routine ops", and an **AI Usage Log** with exact prompts and outputs. |
| Bonus | JWT auth, a mock priority score, deployment. |

They say it takes 4–6 hours and that the evaluation is mostly about **judgment and ownership**. A working CRUD app is the minimum. What they are scoring is whether you think like someone who will shape their architecture. The AI Usage Log is also a test of honesty and how you use AI. Because we're using AI on this task, I'll keep a running log as we go.

## 2. What SuDu AI actually sells

I read sudu.ai. Their product is **an AI-agent ERP for warehouses and manufacturers**:

- **Conversational ERP.** The tagline is "turn your daily grind into a conversation". Their demo prompt is *"Create sales order for Customer Jojo with 10 unit of item SKU001."*
- **Four input channels:** text, voice, upload and capture, and email/WhatsApp.
- **Three AI features:** an AI Analyst for reports, an AI Scheduler for follow-ups and recurring workflows, and AI Integration to sync with accounting systems (SQL Accounting, AutoCount, SAP B1, Dynamics 365).
- **Two products:** a WMS and an MES, sold as better together.
- **Positioning:** against SAP (6–18 month rollouts) and Odoo (heavy customization). They claim about 3 months to go live.

The assessment's "80% of routine operations" line is their pitch. The best submission shows a small, honest version of that pitch inside the production-order module.

## 3. What a proper ERP and MES looks like

**Boundary (ISA-95).** The ERP owns planning and money: sales orders, BOMs, inventory valuation, costing, and releasing a production order. The MES owns execution: sequencing, machine and operator assignment, and traceability. Our dashboard sits at the ERP/MES seam.

**A real production order is more than the five assessment columns.** It has:
- A link to a sales order, a product with a BOM version, and a routing (the operations).
- Planned versus actual quantity, plus scrap and yield.
- Material reservations and issues against inventory.
- Work centre or line, and planned versus actual start and end.
- A lifecycle such as Draft → Released → In Progress → Completed, with Cancelled and On Hold.
- An audit trail of every state change.

**What that implies for our design:**
- Status changes should be **guarded transitions** (a state machine), not a free toggle. A completed order can't go back to pending.
- Every change should be **append-only audited** (who, when, from, to, and why).
- Quantities should be integers or decimals, never floats. Dates should be dates, not strings.
- Writes should be **idempotent** (safe to retry) and carry a version number (**optimistic locking**) so two managers can't overwrite each other.

## 4. How AI lives in an ERP

The industry sources I read agree on one distinction:

| Model | What it means | Examples |
|---|---|---|
| Traditional | Fixed rule-based workflows. | Legacy suites. |
| **AI bolted on** | A copilot or chatbot attached to an old core, often reading stale batch data. | SAP Joule, Dynamics Copilot, NetSuite AI. |
| **AI-native** | The AI layer and the structured data model are designed together. The AI reads and writes records directly, on live data, with governance built into the agent layer. | The newer platforms, and what SuDu positions itself as. |

For manufacturing, the AI features that actually deliver value fall into four groups:
1. **Interface:** natural language to ERP actions, and document or email/WhatsApp to order. This is SuDu's core.
2. **Prediction:** demand forecasting, predictive maintenance, and late-order risk. Predictive maintenance is the most adopted use, at about 78% in one survey I read.
3. **Optimisation:** scheduling and re-sequencing when materials are late or a machine goes down.
4. **Agentic loops:** an agent notices a signal, such as a quality drift or a shortage, and creates a work order or shifts the schedule.

**What "native" means in practice.** There are four requirements:
- A clean, typed, well-labelled domain model that an LLM can reason over.
- **Tools, not text.** The AI acts through the same validated service layer humans use (function calling or MCP), never by writing to the database directly.
- Governance as a first-class feature: permissions, an audit trail, and human approval for risky actions.
- An event stream, so AI sees changes as they happen instead of in nightly batches.

## 5. The main problems and risks

1. **Data quality.** This is the number one barrier in every source. AI on a messy foundation just scales the mess.
2. **Trust and autonomy.** "Autonomous" does not mean "unsupervised". The model needs a clear line between what an agent may do alone and what needs approval, plus an audit trail and escalation.
3. **LLM unreliability on writes.** Models hallucinate IDs, quantities and customers. Our defence is strict schema validation, a confirm-before-commit step, and idempotency.
4. **Security and multi-tenancy.** Agents touch sensitive data, so we need per-tenant isolation, role-based access, and protection against prompt injection from inbound email and WhatsApp.
5. **Integration.** They sync with SQL Accounting, AutoCount, SAP B1 and others. That means retries, mapping and conflict resolution.
6. **Concurrency and consistency.** Two people or agents editing one order, and inventory and production drifting out of sync.
7. **Evaluation.** How do you know the AI is right? You need test sets and metrics, not demos.
8. **Cost and latency** of LLM calls, and **change resistance** on the shop floor.

## 6. The direction I recommend: AI-ready, not AI-flashy

This is a 4–6 hour task, so the AI layer must be small and honest. Here is the plan, in layers.

**Layer 1: Solid traditional core (what is graded).**
Vue 3, Pinia, Express and SQLite, but built properly:
- The backend is split into routes, controller, service and repository. The service holds the business rules and has no HTTP knowledge, so a human API call and an AI call can use the same service.
- A status state machine, input validation, consistent error shapes, and pagination with filters and indexes.
- An `order_events` audit table, and an `ids` format that survives distribution (such as UUID plus a human-readable code).
- The frontend has accessible components, a loading and error state in the Pinia store, and optimistic updates.

**Layer 2: AI-native touches (the bonus, and where we stand out).**
- **Priority score** as a pure, tested function of quantity and due date, with the reasoning returned ("due in 2 days, quantity 500"). The explainable part matters more than the maths.
- **A natural-language order box**, like SuDu's own demo prompt. For example, "Create an order for 200 steel brackets due Friday." The model proposes a structured order, and the user **confirms** before it commits. It calls the same service layer. It needs an LLM key, so I'd build it behind an interface with a deterministic mock fallback, so the repo runs with no key.
- **An automation-rate indicator** (share of orders created by AI versus manually). It makes your "80% of routine operations" paragraph concrete.

**Layer 3: Documented, not built.**
- The microservices split (order service, event bus, AI agent service), caching, Postgres with partitioning, queues, and an MCP-style tool interface for agents. This goes in the README's scalability section.

Optional extras, in priority order: JWT auth, then deployment (Vercel for the frontend, Render for the backend). I'd skip anything that risks the core quality.

## 7. Decisions I need from you

I'll check these with you before building anything.
````

</details>

**What I did with it.** I took the AI-native direction and turned its "guarded transitions", "append-only audit" and "version number" points into code: `ORDER_TRANSITIONS` in the contracts package, the `order_events` audit table, and `If-Match` versioning ([ADR-0005](docs/adr/0005-optimistic-locking-with-if-match.md)). I did not build the wider ERP surface it described (BOMs, routings, inventory), because the brief asks for one module.

### 2. Which language for the agent layer

**Area:** Backend (my design decision) (Model Sonnet 5.5 High)

**Prompt**
> For the agent layer, should we use Rust or Python instead of TypeScript? I care about adapting quickly, not raw speed. Compare them for this task and recommend one.

<details>
<summary>Full response from Claude (raw)</summary>

````text
Rust is possible, but I wouldn't use it here. It would also make adaptation slower, not faster.

**Why Rust is a poor fit for the agent layer:**
- The agent layer is I/O-bound. Almost all its time goes to waiting on LLM calls, so Rust's speed buys nothing measurable.
- It's slower to write. Borrow-checker friction and compile times hurt most in a prototype with a 4–6 hour budget.
- The AI ecosystem is thinner. LLM SDKs, structured-output tooling and agent frameworks are mature in Python and TypeScript. Rust has community crates of varying quality.
- Reviewers can't easily judge it. SuDu's stack is Vue and Node, so a Rust service adds a language they may not maintain.
- You'd also add a second runtime to build, test and deploy, which is the same cost I raised for Python.

**Python versus TypeScript for this task:**
- **Python** wins when you need the ML ecosystem: embeddings, RAG pipelines, fine-tuning, numpy and pandas. We aren't doing any of that in the demo.
- **TypeScript** wins for us. The agent module can import the same Zod schemas from `packages/contracts`, call the same service layer, and run in the same process. Tool definitions and validation are written once.

**Where Rust would earn its place later:**
- CPU-heavy, latency-sensitive work such as scheduling optimisation over thousands of orders, document parsing, or an embedded inference runtime.
- By then it would be a narrow service behind a defined interface, not the whole agent layer.

**How to keep the language swappable.** The agent boundary is defined by `contracts`: the tool schemas plus a small request/response interface. Whether the implementation is TypeScript now, then Python for RAG, then Rust for a hot path, nothing calling it changes. The README can state that as the extraction strategy.

So the plan stays as it was: TypeScript agent module inside `api`. Python `ai-service` is documented as the next extraction target, and Rust gets a one-line mention for performance-critical workers. Should I go ahead and scaffold the monorepo and write `docs/DESIGN.md` on that basis?
````

</details>

**What I did with it.** I went with TypeScript in-process and recorded the rule in [DESIGN.md](docs/DESIGN.md): the tool schemas and the propose and confirm interface are the boundary for a future Python or Rust worker.

### 3. Reviewing the design before any code

**Area:** Backend (my design, reviewed and changed before the build) (Model Opus 5.5 High)

**Prompt**
> There are six things I'd address.
>
> **Issue 1 — Your ERP integration abstraction is too optimistic**
>
> You wrote:
>
> > Swapping our database for the legacy ERP is an adapter change.
>
> Not necessarily. This is an oversimplification.
>
> An existing ERP might have:
>
> - Different order lifecycle rules.
> - Different identifiers.
> - Different validation requirements.
> - Different transaction semantics.
> - Different ownership of production orders.
>
> A database repository and an external ERP integration are not necessarily interchangeable.
>
> My recommendation:
>
> Separate the responsibilities:
>
> ```text
> orders/
> ├── domain/
> │   ├── order.entity.ts
> │   └── order-state-machine.ts
> ├── application/
> │   ├── order.service.ts
> │   └── ports/
> │       └── order.repository.ts
> ├── infrastructure/
> │   ├── prisma-order.repository.ts
> │   └── legacy-erp.adapter.ts
> └── presentation/
>     └── order.controller.ts
> ```
>
> Treat the legacy ERP as an external integration boundary, not simply another database implementation.
>
> Your anti-corruption layer is already a good idea. Make that distinction explicit.
>
> **Issue 2 — Your scalability claims need qualification**
>
> You wrote:
>
> > Any module can later be extracted into its own service.
>
> Technically possible, but having separate folders and interfaces doesn't automatically make a module independently deployable.
>
> For extraction, you'll also need:
>
> - Clear ownership of its data.
> - Explicit communication contracts.
> - Independent deployment.
> - Failure handling.
> - Distributed transaction strategy.
> - Observability across services.
>
> I would change the wording to:
>
> "Modules are designed with explicit boundaries to make future service extraction possible when operational or scaling requirements justify it."
>
> That is more architecturally honest.
>
> **Issue 3 — Authentication is incomplete for production**
>
> JWT and role guards are a good starting point, but you need to consider:
>
> | Concern | Recommendation |
> |---|---|
> | Password security | Argon2id |
> | Token expiry | Short-lived access tokens |
> | Refresh | Rotation and revocation |
> | Brute-force attacks | Login rate limiting |
> | Browser security | Secure token storage strategy |
> | CORS | Explicit trusted origins |
> | Authorization | Server-side permission checks |
>
> Also, don't confuse authentication with authorization.
>
> A manager being authenticated doesn't automatically mean they're authorized to perform every operation.
>
> **Issue 4 — Your AI proposal system needs stronger guarantees**
>
> Your propose → confirm workflow is excellent.
>
> But consider this scenario:
>
> 1. Manager proposes an order update.
> 2. Agent generates a proposal.
> 3. Another manager changes that order.
> 4. First manager confirms the old proposal.
>
> What happens?
>
> You need to prevent stale proposals from executing.
>
> I'd introduce:
>
> ```ts
> interface AgentProposal {
>   id: string;
>   actorId: string;
>   tenantId: string;
>   action: string;
>   payload: unknown;
>   resourceVersion?: number;
>   expiresAt: Date;
>   consumedAt?: Date;
> }
> ```
>
> On confirmation:
>
> - Verify the original actor.
> - Verify authorization again.
> - Verify tenant ownership.
> - Verify proposal expiry.
> - Verify resource version.
> - Enforce single-use execution transactionally.
>
> Also, don't trust the proposal ID alone as authorization.
>
> **Issue 5 — Multi-tenancy is too late in your roadmap**
>
> This is particularly important for an ERP product.
>
> You're building software for warehouses and manufacturers, meaning multiple customers may eventually use the same application.
>
> If multi-tenancy is expected, tenant isolation shouldn't be an afterthought.
>
> At minimum, establish:
>
> ```text
> Order
> ├── id
> ├── tenantId
> ├── code
> ├── productName
> └── status
> ```
>
> Then enforce tenant scoping at the repository/service boundary.
>
> Also consider composite unique constraints:
>
> ```text
> UNIQUE(tenantId, code)
> ```
>
> Don't just add tenantId to the database later and hope everything works.
>
> If this assessment is strictly single-tenant, document that assumption instead.
>
> **Issue 6 — Your deployment choice isn't ideal for a serious ERP**
>
> Vercel + Render is fine for a demo.
>
> But don't confuse demo deployment with production deployment.
>
> For a real ERP, I'd want to evaluate:
>
> - Containerized deployment.
> - Managed PostgreSQL.
> - Secrets management.
> - Automated migrations.
> - Backup and recovery.
> - Monitoring and alerting.
> - CI/CD.
> - Private networking where required.
>
> Also, SQLite-to-PostgreSQL isn't necessarily just changing one Prisma provider setting. Migration and compatibility testing are still necessary.
>
> **Three smaller things I'd fix**
>
> These aren't architectural blockers, but they matter.
>
> | Area | Problem | Suggested fix |
> |---|---|---|
> | Priority scoring | Calling it AI-driven is misleading | Call it explainable priority scoring |
> | Order code | Concurrent creation can generate duplicate codes | Database uniqueness + safe generation |
> | Optimistic locking | If-Match is good, but needs atomic enforcement | Conditional database update using version |
>
> One more thing: your document says Pinia only; TanStack Query noted as next step. That's perfectly reasonable for this assessment. Don't introduce another state management layer without a demonstrated need.

<details>
<summary>Full response from Claude (raw)</summary>

````text
I've updated [docs/DESIGN.md](docs/DESIGN.md) to v2 and folded in all six review points. I haven't committed anything, and there's still no app code.

- **1. ERP integration:** Persistence and integration are now separate ports. `OrderRepository` stores our orders, and `ErpIntegrationPort` with a `LegacyErpAdapter` is the boundary to their ERP. The orders module uses the domain / application / infrastructure / presentation layering from your review. The doc says SuDu has to decide who owns production orders before any write-through, and we only read until then. I dropped the shared "interchangeable" test suite, so the adapter gets its own mapping and error tests.
- **2. Extraction wording:** I used your wording. Section 14 also lists what extraction actually needs: data ownership, versioned contracts, independent deployment, failure handling, a consistency strategy and observability.
- **3. Auth:**
  - **Build:** Argon2id, short-lived access tokens, login rate limiting, explicit CORS, startup failure if the JWT secret is missing, and a role-and-tenant permission matrix checked server-side.
  - **Document only:** refresh rotation and revocation, secure browser token storage, and OIDC.
- **4. Agent proposals:** Proposals are stored with actor, tenant, target order and the order version seen at proposal time. Confirm re-checks actor, authorization, expiry and version, and returns `409 STALE_PROPOSAL` if someone changed the order meanwhile. Single use is enforced by a conditional update in the same transaction.
- **5. Multi-tenancy:** `tenantId` is in the model from day one, with `UNIQUE(tenantId, code)` and scoping at the repository. The seed has two tenants, and the tests prove isolation.
- **6. Deployment:** Vercel and Render are labelled a demo. The doc lists what production would need, and says SQLite to Postgres is a migration project with Postgres CI as a next step.
- **Smaller fixes:**
  - The priority score is now called "explainable priority scoring" and is explicitly not AI.
  - Order codes come from a per-tenant counter incremented atomically inside the create transaction.
  - `If-Match` is enforced with `UPDATE … WHERE version = ?`, and zero rows updated returns `409`.
  - Pinia stays the only state layer.

Multi-tenancy, the agent safeguards and the stronger auth add real work to a 4–6 hour task. If time runs short, the build order is core, then auth, then agent, then Docker and deploy, and we cut from the end. Section 16 has the risks.

Do you approve v2 so I can start building the core, or do you want to review it first?
````

</details>

**What I did with it.** I read v2 and approved it before the build started. The two-port split became [ADR-0007](docs/adr/0007-erp-adapter-not-repository.md). Tenant isolation became [ADR-0004](docs/adr/0004-multi-tenant-from-day-one.md) and has tests. Stale proposals are refused with `STALE_PROPOSAL`, also tested.

### 4. A board a first-time user understands

**Area:** Frontend (AI's ideas, my decisions) (Model Sonnet 5.5 Extra)

**Prompt**
> Turn the order list into a Jira-style board: drag and drop, click a card for its details. Use the UI/UX skills. Plan first, then show me a mockup with three themes and three UX approaches. A first-time user should understand it without a guide and think "easy and smooth". Friendly, without losing any function.

<details>
<summary>Full response from Claude (raw) · The final reply of that turn. The short working notes between tool calls are left out</summary>

````text
The mockup is published at https://claude.ai/artifact/NJy9P1J3QvXQEtB9LtLK1v. It's private, so only you can open it until you share it from the page's Share menu. I didn't open it or screenshot it, so I haven't seen how it renders. If something overlaps or looks off, tell me and I'll fix it.

## The plan

The page is a Jira-style board. A first-time user should never need a manual, because every action is visible on the screen.

- **Board:** To do, Doing and Done columns. A dotted grip on each card shows it can be dragged.
- **Detail panel:** clicking a card opens a side panel (code, due date, a "Where is it?" stepper, why it's urgent, history) without leaving the board.
- **Assistant:** a slim "tell me what you need" bar sits on top.
- **Drag alternatives:** every drag also has a button (Start or Mark done), plus tapping a step in the panel. This keeps it usable by keyboard and on a phone.
- **Undo:** every move shows an Undo toast, so a mistake never feels risky.

## Three themes

Each is shown with the panel open. The board is interactive: drag cards, click a card, press Start.

| Theme | Feel | Palette and style |
|---|---|---|
| **A · Paper** | Warm and friendly, your SuDu brand | Cream and deep green, Figtree font, 16px rounded corners |
| **B · Fresh** | Clean and clear, closest to Jira | Cool white and blue, Inter font, 8px corners |
| **C · Night shift** | Easy on the eyes in dim factories | Dark with mint green, DM Sans font, 12px corners |

## Three UX feelings

These use the Paper theme.

1. **Guided:** a welcome strip with three steps and two coach bubbles. One points at the assistant, one at the first card ("Grab the dots and drag me to Doing, or press Start").
2. **Fluid:** a card caught mid-drag. It's lifted and tilted, a ghost marks where it came from, and the target column glows with "Drop here to move…".
3. **Reassured:** a "marked done" toast with an Undo button, and the detail panel showing the finished state.

## What is mockup only

The panel needs a few things the app doesn't have yet:
- **History:** the API has no order history yet, so the panel's History list is invented for the mockup.
- **Order fields:** "Created by" and the order's created date would need new fields.
- **Panel actions:** Edit and Cancel order are drawn but not wired.

The board is also limited to 100 orders, as before.

Which theme and UX feeling should I build into the real app?
````

</details>

**What I did with it.** I chose the Fresh theme and only that was built. The mockup also showed Undo after Mark done. I rejected that, because Done is final in the API and changing it is a business decision ([ADR-0009](docs/adr/0009-board-follows-the-lifecycle.md)). The result is written down in [UI.md](UI.md) so later UI changes start from it.

### 5. Auditing the repo against SuDu's seven criteria

**Area:** Both (Model Opus 5.5 High)

**Prompt**
> SuDu grades on seven criteria: code quality, functionality, scalability, testing, documentation, leadership and ownership, and bonus features. Audit this repo against each one, fix the real gaps test-first, and reorganise the docs around the criteria. Give me evidence, not claims.

<details>
<summary>Full response from Claude (raw) · The final reply of that turn. The short working notes between tool calls are left out</summary>

````text
Everything is done except the deploy, which needs your accounts. All 243 tests pass (19 contracts, 136 API, 88 web), both apps type-check and build, and there are no broken links in the docs. I also rebuilt the Docker stack and checked the new summary endpoint through it, then stopped it (your data volume is kept). Nothing is committed yet.

## Code changes, by SuDu criterion

- **Scalability:** the audit found a real bug. The progress strip counted only the 100 orders loaded on the board, so it would show wrong numbers for any customer with more.
  - It now comes from a new `GET /api/orders/summary`, which counts in the database across all orders.
  - It's tested the same way against both the in-memory test version and the real SQLite database.
- **Code quality:**
  - **Import loop removed:** `common` and `users` imported each other. Moving `AuthGuard` into `users` fixed it, and I redrew the dependency diagram to match.
  - **Duplicated styling merged:** the urgency and due-date styling copied between the card and the panel now lives in one place.
  - **List view matches the board:** it now uses the board's words (To do, Doing, Done) and the theme colours.
- **Bonus, tied to SuDu's goal:** the board now shows "N% created by the assistant". DESIGN.md promised this measure of the 80% automation goal, but it was never built.

## AI usage: spec files instead of a prompt log

| File | What it shows |
|---|---|
| `AGENTS.md` (and `CLAUDE.md`) | The rules the AI works by: which documents it treats as the source of truth, the rules it may not break, and when it must stop and ask you |
| `docs/REQUIREMENTS.md` | Every requirement in the brief, plus seven of yours, each linked to its code and the test that proves it |
| `docs/API.md` | The full endpoint reference, with examples and curl commands |
| `docs/adr/` | Ten decision records, each with what was rejected and when to revisit |
| `docs/AI-WORKFLOW.md` | The method: spec first, then tests, then human approval. It covers the decisions you made, where the AI was wrong and how that was caught, and the mockup-of-three-themes step |

`AI-WORKFLOW.md` still says plainly that the AI wrote most of the code. It also says that `REQUIREMENTS.md`, `API.md`, the ADRs and `AGENTS.md` were written near the end, while `DESIGN.md` and `UI.md` guided the work as it happened. A reviewer who checks the git history will see exactly that, so being upfront protects you.

## README

The README now opens with a reviewer guide that maps each of the seven criteria to its evidence. Each criterion has its own section. There are four new screenshots (board, detail panel, phone view, assistant proposal), the decision table, and four open questions you could take to SuDu.

## Deploying needs you

I can't use your Render or Vercel accounts. These steps follow the configs in the repo, but I haven't run them:

1. **API on Render.** Use New → Blueprint and pick this repo, which reads `render.yaml`. Note the URL it gives you.
2. **Web on Vercel.** Import the repo and set the root directory to `apps/web`. Set the environment variable `VITE_API_URL` to the Render URL. If the install fails on pnpm 12, also set `ENABLE_EXPERIMENTAL_COREPACK=1`.
3. **Connect them.** On Render, set `CORS_ORIGINS` to your Vercel URL.

The free Render tier sleeps when idle and wipes its database on restart, so the demo reseeds itself; the README already says this. Once it's live, tell me the URLs and I'll put them in the README.

## Committing

I'd split the work into four commits:
1. The import-loop fix
2. The server-side summary
3. The styling cleanup
4. The docs

Should I commit it as four commits, or do you want to review first?
````

</details>

**What I did with it.** I accepted the fixes. The summary endpoint is [ADR-0008](docs/adr/0008-server-side-summary.md), and the import loop is gone. The audit also produced [REQUIREMENTS.md](docs/REQUIREMENTS.md) and the reviewer guide at the top of this README.

### 6. Deploying the API and the web app

**Area:** Backend and deployment (Model Sonnet 5.5 high)

**Prompt**
> Which environment variables does the Render service need, and which does the blueprint already cover?

<details>
<summary>Full response from Claude (raw)</summary>

````text
Almost none. `render.yaml` already provides two of the three:

| Variable | Set by | You do |
|---|---|---|
| `JWT_SECRET` | Render generates a random value (`generateValue: true`) | Nothing |
| `DATABASE_URL` | Fixed in `render.yaml` (`file:/tmp/app.db`) | Nothing |
| `CORS_ORIGINS` | **You.** It's marked `sync: false`, so Render asks for it when you apply the Blueprint | Enter the web app's URL |

`NODE_ENV` and the port are handled by the Dockerfile and Render.

The catch is that `CORS_ORIGINS` is the one Render will ask for, and you won't have the Vercel URL yet. Two ways around it:

- **Guess it now.** Vercel names the URL after the project, so enter `https://dashboard-ordering.vercel.app`. If Vercel gives you a different URL, change it afterwards in the Render service's **Environment** tab.
- **Fill it in after the Vercel deploy** in the same Environment tab. Saving triggers a redeploy.

Don't leave it empty for good. An empty value means the API allows no browser origin at all, and the web app's requests will be blocked. It has to be the exact URL: `https://`, no trailing slash. To allow Vercel preview URLs too, separate several URLs with commas.
````

</details>

**What I did with it.** Once the web app had its URL, `CORS_ORIGINS` was set to that exact URL (also written into the blueprint) and the API was redeployed. The assistant also found that `render.yaml` had no plan set and would have defaulted to a paid instance, so the blueprint now says `plan: free`. I checked the live site myself (see the Deployment section above).

### 7. Browser tests, screenshots and CI

**Area:** Frontend testing (AI wrote the tests, I set the approach)

**Prompt**
> Set up CI that runs Playwright end-to-end tests, with a script and a screenshot of each step. The API can be a simple mock using if and else; I don't need a real backend for these tests. (Model Opus 5.5 High)

<details>
<summary>Full response from Claude (raw) · The final reply of that turn. The short working notes between tool calls are left out</summary>

````text
I added the CI workflow and 25 Playwright browser tests with step-by-step screenshots. The suite passes locally, including three repeat runs in CI mode and a run from a clean copy of the repo (install, build, `pnpm test`, `pnpm e2e`). The GitHub workflow itself hasn't run yet, because that needs a push. Nothing is committed.

## Browser tests (`apps/e2e`)
- **Mocked API:** `support/mock-api.ts` is a plain if/else stand-in for the API, with five seed orders held in memory. The tests need no database or backend. They can also force failures on demand, such as a 409 or a validation error.
- **Guard against drift:** a test fails if the page calls an endpoint the mock doesn't know.
- **What the 25 tests cover:**
  - sign-in, wrong password, and viewer read-only
  - board and progress numbers
  - Start and Undo, checking that the fresh `If-Match` version is sent
  - real-mouse drag and drop, both a legal move and a blocked one
  - cancel confirm
  - a 409 rolling the card back
  - the order panel and its history
  - create-order validation
  - the assistant's propose-then-confirm, including "Not now" and a request it can't understand
  - the phone layout at 390px
- **Screenshots:** each test saves numbered screenshots to `apps/e2e/screenshots/` (23 images). These are generated and git-ignored.
- **Running it:** `pnpm e2e`. The first time on a machine, run `pnpm --filter @dashboard/e2e browsers` to install Chromium.

## CI (`.github/workflows/ci.yml`)
- The `checks` job installs from the lockfile, builds everything (including the type checks) and runs `pnpm test`.
- The `e2e` job runs `pnpm e2e` and uploads the HTML report and screenshots as an artifact on every run. Traces are uploaded when it fails.

## Bug found and fixed
The browser suite caught something the unit tests missed. After pressing "Mark done" in the order panel, the focused button disappears, focus falls back to the page, and Esc stopped closing the panel.

I wrote a failing unit test first, then moved the Escape handler to the document. It stays out of the way when a dialog is open, so cancelling the confirm doesn't also close the panel. I changed one existing test to dispatch Esc through the document listener, and the new tests cover the behaviour that broke.

## Docs updated
README, REQUIREMENTS (new row T-3, counts now 245 unit and API tests plus 25 browser tests), AGENTS, UI.md and AI-WORKFLOW (a new "where the AI was wrong" row for the Esc bug).

## Caveats
- The tests run against the mock, not the real API, and only in Chromium. The README says so.
- The README now has a CI badge pointing at `arehh04/dashboard-ordering`. It will show "no status" until the first push.
- My scratch clean-room copy is still in the scratchpad, because the safety check blocked deleting it. It's outside the repo and harmless, but you can delete it.

Should I commit these changes?
````

</details>

**What I did with it.** I kept the 25 tests and the fix. The first GitHub Actions run passed. The tests use a mocked API and run in Chromium only, and the Testing section says so.
