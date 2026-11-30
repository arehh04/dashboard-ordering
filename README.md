# Production Order Dashboard

A production-order module for an AI-driven ERP: managers can view, create and update production orders from a Vue 3 dashboard, backed by a NestJS API, and can also ask an assistant to do it in plain language, with a confirm step before anything changes.

Built as the SuDu AI senior full-stack pre-task. Design rationale and trade-offs are in [docs/DESIGN.md](docs/DESIGN.md).

**Live demo:** not deployed yet. Deploy configs are in `apps/web/vercel.json` and `render.yaml` (see [Deployment](#deployment)).

## Contents

1. [Quick start](#quick-start)
2. [What is implemented](#what-is-implemented)
3. [Architecture](#architecture)
4. [Technical choices](#technical-choices)
5. [API](#api)
6. [Testing strategy](#testing-strategy)
7. [Scalability and microservices](#scalability-and-microservices)
8. [Assumptions and known limitations](#assumptions-and-known-limitations)
9. [How this supports automating 80% of routine operations](#how-this-supports-automating-80-of-routine-operations)
10. [Deployment](#deployment)
11. [AI Usage Log](#ai-usage-log)

## Quick start

Demo accounts (seeded; password for all: `Passw0rd!demo`):

| Email | Role | Can do |
|---|---|---|
| `manager@acme.test` | manager | everything below |
| `viewer@acme.test` | viewer | read only |
| `manager@borealis.test` | manager (other company) | sees none of Acme's orders |

### Option A: Docker (one command)

```bash
docker compose up --build
```

Open http://localhost:8080. The API creates and seeds its SQLite database on first start.

### Option B: local development

Requires Node 20+ and pnpm.

```bash
pnpm install
cp .env.example apps/api/.env          # then edit if you like
pnpm --filter @dashboard/contracts build
cd apps/api
npx prisma generate
npx prisma db push                      # creates the SQLite database
npx ts-node prisma/seed.ts              # demo tenants, users and orders
cd ../..
pnpm dev                                # API on http://localhost:3000 and web on http://localhost:5173
# or separately: pnpm dev:api  and  pnpm dev:web (web proxies /api to the API)
```

If port 5173 is busy, Vite picks the next free port and prints it.

### Run the tests

```bash
pnpm test    # contracts + api + web
```

## What is implemented

| Requirement | Where |
|---|---|
| List orders: Order ID, Product, Quantity, Status, Due date | Default **board** (To do, Doing, Done) with one card per order (`OrderBoard.vue`, `OrderCard.vue`), plus a **list** view with the full table (`OrderTable.vue`) |
| Create order: product, numeric quantity, date picker | `OrderForm.vue` (native date input) |
| Update status button | One obvious button per card (Start, Mark done); cancel and move-back sit under More. Only transitions the lifecycle allows are offered |
| Responsive and accessible | The assistant is the front door (a plain-language box at the top, with a confirm step), and new orders open in a dialog. Board columns stack on small screens, and the list view's table stacks into cards; semantic table and caption, labelled controls, `aria-describedby` errors, `aria-live` status, visible focus, skip link, status shown as text plus glyph (not colour alone) |
| Pinia state management | `stores/orders.ts` (optimistic updates with rollback), `stores/auth.ts` |
| `GET/POST/PATCH /api/orders` | `apps/api/src/modules/orders` |
| Validation and error handling | Shared Zod schemas; one error shape; correct status codes |
| Database | SQLite via Prisma (schema in `apps/api/prisma/schema.prisma`, seed in `prisma/seed.ts`) |
| Unit tests (2+ required) | 195 tests: see [Testing strategy](#testing-strategy) |
| JWT authentication (optional) | Argon2id, 15-minute tokens, login throttling, role checks |
| Priority score (optional) | Explainable score from quantity and due date, returned with reasons |
| Assistant (beyond the brief) | Propose, then confirm; see below |
| Deployment (optional) | Configs written, **not yet deployed** |

### Beyond CRUD

- **Guarded lifecycle.** `PENDING ⇄ IN_PROGRESS → COMPLETED`, and `PENDING`/`IN_PROGRESS → CANCELLED`. Completed and cancelled are final. Illegal moves return `409 INVALID_TRANSITION`.


```mermaid
stateDiagram-v2
    [*] --> PENDING: create
    PENDING --> IN_PROGRESS: start
    IN_PROGRESS --> PENDING: pause
    IN_PROGRESS --> COMPLETED: finish
    PENDING --> CANCELLED: cancel
    IN_PROGRESS --> CANCELLED: cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
```

*Figure: order lifecycle. Any other move returns `409 INVALID_TRANSITION`.*
- **No lost updates.** The UI sends the order version it saw (`If-Match`). The database update is a compare-and-set on that version, so two managers cannot silently overwrite each other (`409 VERSION_CONFLICT`).
```mermaid
sequenceDiagram
    participant A as Manager A
    participant B as Manager B
    participant API
    participant DB as SQLite
    A->>API: PATCH status, If-Match: 3
    B->>API: PATCH status, If-Match: 3
    API->>DB: UPDATE ... WHERE id=? AND version=3
    DB-->>API: 1 row changed (version now 4)
    API-->>A: 200 OK
    API->>DB: UPDATE ... WHERE id=? AND version=3
    DB-->>API: 0 rows changed
    API-->>B: 409 VERSION_CONFLICT
```

*Figure: two managers change the same order at once. The compare-and-set lets exactly one win.*

- **Audit trail.** Every create and status change is recorded (who, when, from, to, and whether a person or the assistant did it): `GET /api/orders/:id/events`.
- **Multi-tenant from day one.** Every row has a `tenantId` taken from the login token, never from the request. Order codes are unique per tenant (`UNIQUE(tenantId, code)`) and generated atomically.
- **Explainable priority.** `score = 100 × (0.6 × urgency + 0.4 × size)`. Urgency rises as the due date approaches (30-day horizon); size rises with quantity (cap 1,000). It is a transparent heuristic, **not machine learning**. Each order shows why ("Due in 2 days · Quantity 850 is high"). The weights are tunable assumptions.
- **Assistant with a confirm step.** Type "Create an order for 200 steel brackets due Friday" or "start PO-000002". The assistant shows exactly what it will do; nothing is written until you click Confirm. Confirming goes through the same service, validation and permissions as the normal API, and the proposal is bound to the person who made it, expires after 5 minutes, works once, and is refused if the order changed in the meantime (`409 STALE_PROPOSAL`). The "model" is a deterministic mock so the demo needs no API key; the interface is where an LLM provider plugs in, and its output is validated as untrusted input either way.

## Architecture

A modular monolith in a pnpm monorepo.

```
 apps/web  (Vue 3, TypeScript, Pinia, Tailwind)
     │  HTTPS, JSON, Bearer token
     ▼
 apps/api  (NestJS on Fastify)
   presentation   controllers: parse input with shared Zod schemas, call services
   application    OrderService, AgentService, AuthService: all rules and permission checks
   domain         state machine, priority scoring (pure functions, no framework)
   infrastructure Prisma repositories; legacy ERP adapter (stub)
     │
     ▼
   SQLite (demo)  ← PostgreSQL is the documented production target

 packages/contracts   Zod schemas, DTO types, status transitions: shared by web and api
```

![How a request moves through the system](docs/diagrams/animated/request-flow.svg)

The assistant never writes directly. It proposes, a human confirms, and a stale proposal is rejected:

![Assistant propose and confirm sequence](docs/diagrams/animated/assistant-propose-confirm.svg)

Sources: [request-flow.html](docs/diagrams/request-flow.html) and [assistant-propose-confirm.html](docs/diagrams/assistant-propose-confirm.html).

### Data model

```mermaid
erDiagram
    TENANT ||--o{ USER : has
    TENANT ||--o{ ORDER : owns
    TENANT ||--|| ORDER_COUNTER : "issues codes via"
    ORDER ||--o{ ORDER_EVENT : "audited by"
    USER ||--o{ AGENT_PROPOSAL : creates
    ORDER ||--o{ AGENT_PROPOSAL : "targeted by"
    ORDER {
        string id PK
        string tenantId
        string code "UNIQUE per tenant"
        string productName
        int quantity
        string dueDate
        enum status
        int version "optimistic lock"
        enum source "MANUAL, AGENT, LEGACY_SYNC"
        string externalRef "ERP link"
    }
    ORDER_EVENT {
        string orderId
        enum type
        enum fromStatus
        enum toStatus
        string actorId
        enum actorType "USER or AGENT"
    }
    AGENT_PROPOSAL {
        string action
        string payload
        int resourceVersion "staleness check"
        datetime expiresAt "5 minutes"
        datetime consumedAt "single use"
    }
    USER {
        string email "unique"
        enum role "manager or viewer"
    }
    ORDER_COUNTER {
        int next
    }
```

*Figure: data model (`apps/api/prisma/schema.prisma`). Every table carries `tenantId`; in the schema, relations are enforced in the repository layer rather than with foreign keys.*

### Diagram gallery

Branded diagrams as animated SVG (a token traces the main path; motion is off when your system asks for reduced motion), with editable HTML sources in [docs/diagrams](docs/diagrams):

| Diagram | Shows | Source |
|---|---|---|
| Request flow | Browser to API to database and ERP adapter | [html](docs/diagrams/request-flow.html) |
| Propose and confirm | The assistant's sequence, including the stale-proposal 409 | [html](docs/diagrams/assistant-propose-confirm.html) |
| Order lifecycle | Legal status moves | [html](docs/diagrams/order-lifecycle.html) |
| Data model | Entities and cardinality | [html](docs/diagrams/data-model.html) |
| Dependency graph | Module imports, including one real cycle (`common` and `users`) | [html](docs/diagrams/dependency-graph.html) |

![Module dependency graph](docs/diagrams/animated/dependency-graph.svg)

![Order lifecycle](docs/diagrams/animated/order-lifecycle.svg)

![Data model](docs/diagrams/animated/data-model.svg)

Key design points (details and reasons in [docs/DESIGN.md](docs/DESIGN.md)):

- **One service layer for everyone.** Humans (via HTTP) and the assistant both call `OrderService`. There is no path that writes to the database around the business rules.
- **Persistence and ERP integration are different things.** `OrderRepository` stores our orders. `ErpIntegrationPort` is the boundary to an external ERP that may have its own lifecycle, identifiers and validation. `LegacyErpAdapter` is an anti-corruption layer (mapping and error translation), deliberately not another repository. See [assumptions](#assumptions-and-known-limitations).
- **Shared contracts.** The same Zod schemas validate the form in the browser and the request on the server. The status transition table lives in one place and drives both enforcement and which buttons the UI shows.

## Technical choices

| Choice | Why |
|---|---|
| **Vue 3 + TypeScript + Pinia** | Required stack. Composition API with `<script setup>`; Pinia is the only client state layer (a second one, such as TanStack Query, is not justified yet). |
| **Tailwind CSS** | Fast, consistent, accessible styling with no component-library lock-in. |
| **NestJS on Fastify** | Module boundaries, dependency injection and guards map directly onto a modular monolith that can later be split. Fastify for lower overhead than Express. Pinned to Nest 11 (CommonJS); Nest 12 is ESM-only and did not fit the toolchain. |
| **Zod in `packages/contracts`** | One definition of "valid" for browser, API and assistant tools. |
| **SQLite + Prisma** | Zero-setup demo with real SQL and constraints, typed queries, migration path to PostgreSQL. SQLite runs with a one-connection pool so concurrent writers queue instead of failing. |
| **Argon2id (`@node-rs/argon2`)** | Current password-hashing recommendation; prebuilt binaries, no compiler needed. |
| **JWT (`@nestjs/jwt`)** | Stateless, short-lived access tokens. The browser keeps the token in memory only. |
| **`@fastify/rate-limit`, `@fastify/cors`** | Per-IP login limit; explicit CORS allow-list, no wildcard. |
| **Jest + Supertest-style injection** | API tests, including real-database integration tests. |
| **Vitest + Vue Test Utils** | Component and store tests for the frontend. |
| **pnpm workspaces** | Shared contracts package without publishing it. |
| **Docker Compose** | Same environment for every reviewer. |

## API

Base path `/api`. JSON. `Authorization: Bearer <token>` on everything except login and health.

| Method | Path | Role | Purpose |
|---|---|---|---|
| POST | `/auth/login` | public | Email and password; returns a 15-minute access token |
| GET | `/health` | public | Liveness |
| GET | `/orders` | viewer, manager | List. Query: `status`, `q`, `page`, `pageSize` (max 100), `sort` (`priority`, `dueDate`, `-createdAt`, …) |
| POST | `/orders` | manager | Create `{ productName, quantity, dueDate }` |
| GET | `/orders/:id` | viewer, manager | One order |
| PATCH | `/orders/:id` | manager | Change status `{ status }`; header `If-Match: <version>` required |
| GET | `/orders/:id/events` | viewer, manager | Audit trail |
| POST | `/agent/propose` | manager | `{ text }` → proposal (writes nothing) |
| POST | `/agent/confirm` | manager | `{ proposalId }` → executes it |

Every error has the same shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Validation failed", "details": [{ "path": "quantity", "message": "must be greater than 0" }] } }
```

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad input, malformed JSON, missing `If-Match` |
| 401 | `UNAUTHENTICATED` | Missing, invalid or expired token; wrong password |
| 403 | `FORBIDDEN` | Role not allowed |
| 404 | `NOT_FOUND` | Unknown order, or an order that belongs to another tenant |
| 409 | `INVALID_TRANSITION`, `VERSION_CONFLICT`, `STALE_PROPOSAL` | Lifecycle, concurrent edit, or outdated assistant proposal |
| 429 | `RATE_LIMITED` | Too many login attempts |
| 500 | `INTERNAL` | Unexpected; details are logged, never returned |

## Testing strategy

**195 automated tests**, all passing at the time of writing: contracts 19, API 132, web 37.

The approach: put business rules in pure functions that are cheap to test exhaustively, test the service layer against a fake repository, prove the real repository against the **same contract suite**, then test the HTTP surface end to end against a real (temporary) SQLite database. Keep UI tests few and about behaviour.

| Level | What it proves |
|---|---|
| Domain (Jest) | Every allowed and forbidden status transition; priority scoring including overdue, closed orders and ordering |
| Service (Jest, in-memory repo) | Order creation rules, permissions, tenant scoping, pagination, priority sort |
| Repository contract (Jest) | One suite run against the in-memory fake **and** the Prisma/SQLite implementation: per-tenant codes, **unique codes under 20 concurrent creates**, **exactly one of two concurrent updates with the same version wins**, tenant isolation |
| Auth (Jest) | Argon2id hashes, token claims, generic failure message, account lockout and recovery, tampered/expired/forged tokens |
| HTTP end to end (Jest) | Auth and roles, validation details, `If-Match` and 409s, tenant isolation across two tenants, CORS allow-list, login rate limit, error shapes, malformed JSON |
| Assistant (Jest) | Propose never writes; confirm is single-use (including concurrent confirms); wrong user, wrong tenant, expired, and **stale-version** proposals are refused; permissions re-checked at confirm; untrusted model output rejected |
| Legacy adapter (Jest) | Status and identifier mapping, rejection of unmappable rows, error translation |
| Frontend (Vitest) | Store (load, optimistic update, rollback, conflict refresh, filters), table (columns, valid actions only, read-only mode, empty state), form (validation, ARIA wiring, server errors), assistant box (nothing runs before Confirm, stale proposals), auth store, HTTP client |

Development followed test-first: failing test, then the smallest implementation. Two bugs were caught this way before reaching a browser: a crash on number inputs in the order form, and Fastify's rate-limit error being reported as a 500.

**Not covered (stated honestly):** browser end-to-end tests (Playwright is a documented next step), load testing, accessibility auditing with automated tools or real screen readers, and hosted deployment. `docker compose up --build` was smoke-tested (images build, API healthy and seeded, login and orders work through the nginx proxy); the Render and Vercel configs have not been run. The UI was exercised manually in a browser (login, list, status change), not under an automated suite.

## Scalability and microservices

**Built in now:** pagination with a hard maximum; indexes led by `tenantId`; UUID identifiers; stateless API (JWT); a repository port; atomic optimistic locking; tenant scoping at the repository.

**Next steps for thousands of orders and many tenants**, in order:

1. **PostgreSQL.** This is a migration project, not a config switch: regenerate migrations, review date/decimal/case-sensitivity/locking differences, run the whole suite against Postgres in CI. Then connection pooling and keyset pagination.
2. **Redis** for caching list and summary reads, and for shared rate-limit and login-throttle state (both are per-instance today).
3. **Materialise priority** (a stored, indexed column updated on change and by a daily job). Today `sort=priority` scores up to 5,000 rows in memory, which is fine for the demo and not for a very large tenant.
4. **Queue (BullMQ, later Kafka/NATS)** for ERP sync, notifications and assistant jobs; **WebSocket/SSE** for live updates.
5. **Horizontal scaling** behind a load balancer; read replicas.
6. **Extract services only when justified.** Folders and interfaces do not make a module independently deployable. Extracting `orders` would also need its own data ownership, versioned contracts, an independent deployment pipeline, failure handling (timeouts, retries, circuit breakers), a distributed-consistency strategy (outbox, idempotency, sagas) and cross-service observability. The ports and `packages/contracts` here are the seam. A Python `ai-service` (RAG, ML) would be extracted on the same terms; the assistant's tool schemas are already runtime-neutral. Rust would earn a place only for a narrow, CPU-bound worker (for example schedule optimisation), not for the I/O-bound agent layer.
7. **Observability** (OpenTelemetry tracing, structured logs, metrics, alerts) and **row-level security** in PostgreSQL as defence in depth.

## Assumptions and known limitations

- **SuDu's real ERP is unknown to this repo.** The legacy adapter uses an invented row shape to demonstrate the pattern. Who owns production orders (this module or the existing ERP) must be decided per capability before any write-through; until then the rollout is read-only mirroring.
- **Single deployment, multiple tenants.** Users belong to one tenant. Emails are globally unique in the demo so login does not need a tenant picker.
- **Roles:** only `manager` and `viewer`. No self-service signup, password reset or refresh tokens (rotation and revocation are documented, not built). Re-login is required after 15 minutes or a page reload, because the token is kept in memory only.
- **Order data is deliberately small:** product name as free text (no product catalogue, BOM, routing or inventory), quantity as a whole number up to 1,000,000, due date as a calendar date. A due date in the past is rejected at creation.
- **The assistant's "model" is a deterministic mock** with a small set of phrasings. It is not an LLM, and no claim is made about LLM accuracy.
- **The priority score is a heuristic**, not machine learning; weights and caps are assumptions.
- **Login throttling is per instance** (in memory). Behind several instances it needs shared state.
- **SQLite on a hosted free tier is ephemeral;** the demo reseeds on start. Do not treat the Compose or Render setups as production.
- **Seed passwords and the Compose default `JWT_SECRET` are for local demos only.**

## How this supports automating 80% of routine operations

Most of a production planner's day is routine: re-keying orders from emails and chat messages, chasing which jobs matter most, and updating statuses so everyone sees the same picture. This module turns those three chores into software work. A manager can simply say what they need, "create an order for 200 brackets due Friday", and the system prepares it for a one-click confirmation instead of someone typing it into forms. Every order carries a plain-language priority ("due in 2 days, large quantity") so the team stops debating what to run next, and status changes are checked against the real lifecycle so errors are caught before they reach the shop floor. Humans stay in control: nothing the assistant proposes happens until a person approves it, and every change is recorded with who or what made it. As more routine steps (inbound email and WhatsApp orders, scheduling, stock checks) are handled the same way, the manager's time shifts from data entry to decisions, which is how we get to automating the large majority of routine operations without giving up accountability.

## Deployment

Not deployed. Prepared configuration:

- **Web:** Vercel, root `apps/web`, `apps/web/vercel.json`; set `VITE_API_URL` to the API URL.
- **API:** Render via `render.yaml` (Docker); set `CORS_ORIGINS` to the web origin.
- **Local/reviewer:** `docker compose up --build`.

```mermaid
flowchart LR
    subgraph Demo["Demo (this repo)"]
        W1[Web on Vercel] --> A1[API on Render, Docker]
        A1 --> S[(SQLite)]
        A1 -.stub.-> L1[LegacyErpAdapter]
    end
    subgraph Prod["Production target"]
        W2[Web on CDN] --> LB[Load balancer]
        LB --> A2[API replicas]
        A2 --> PG[(Managed PostgreSQL)]
        A2 --> Q[Queue and workers]
        A2 --> L2[ERP adapter] --> ERP[(Customer ERP, on-prem)]
    end
    Demo ==>|"swap adapter, DB and host"| Prod
```

*Figure: demo topology versus the production target. The API contract stays the same; the database, host and ERP adapter are what change.*

This is a demo topology. A production ERP would use containerised workloads on an orchestrated platform, managed PostgreSQL with tested backups and point-in-time recovery, a secrets manager, reviewed and automated migrations in CI/CD, monitoring and alerting, and private networking (including to a customer's on-premise ERP where needed).

## Project layout

```
apps/web                 Vue 3 dashboard
apps/api                 NestJS API (modules: orders, users, agent, legacy-erp)
  prisma/                schema and seed
  test/                  end-to-end tests and shared test support
packages/contracts       Shared Zod schemas, types and status transitions
infrastructure/          Dockerfiles, nginx config, deployment notes
docs/DESIGN.md           Architecture, decisions, trade-offs
docs/ai-session-transcript.md  Full AI session transcript (see AI Usage Log)
docker-compose.yml       One-command local run
render.yaml              Demo API deployment
```

## AI Usage Log

**Tool:** Claude Code (Anthropic's Claude), used in a terminal session from the first commit to the final diagrams. It also did web research on SuDu AI's public site and on public articles about AI-native ERP/MES.

**How I used it, plainly:** Claude wrote most of the code and tests. I set the direction, made the architectural calls, wrote the design critique that changed the plan, and reviewed what came back. I ran the final git commands myself. I treat the code as mine to explain and maintain, and the log below says where the assistant's first answer was wrong and had to change.

> **Full record.** [docs/ai-session-transcript.md](docs/ai-session-transcript.md) is the readable transcript: every prompt as I sent it, every assistant reply in full, and a one-line summary of each tool action. Raw tool output and internal reasoning are left out, and my email and local username are redacted. Prompt numbers below match the transcript. Responses here are condensed; the transcript has the exact wording. Choices I made through the app's option pickers (for example the scope answers in step 3) are not separate prompts in the transcript.

### Prompts and how each was used

**Prompt 1: repository setup**
I pasted the assessment brief and asked for a folder, `git init`, and a push to a repo called "dashboard ordering".
Output: folder, README, `.gitignore`, first commit. It asked before creating a public repo, and I answered "Yes, public" (prompt 2).
Used as-is. GitHub names cannot contain spaces, so the repo is `dashboard-ordering`.

**Prompt 3: assessment analysis and direction**
I asked what the assessment really wants and how an AI-driven ERP differs from a traditional one, and asked for research on what a proper ERP looks like.
Output: a summary of the brief; findings from sudu.ai and public sources (ISA-95 ERP/MES boundary, "AI-native vs bolted-on", data quality as the main risk); a three-layer plan; open decisions.
I rejected "AI everywhere". I chose an explainable (non-ML) priority score plus an assistant that must ask for confirmation. In the same step I picked "Full agent demo", SQLite and TypeScript, JWT, Docker Compose, and a later deployment.

**Prompt 4: target structure and the existing-ERP idea**
I pasted a proposed stack and monorepo layout. I added my own point: SuDu AI probably already runs an ERP, so we should adapt to it with a custom adapter rather than migrate everything.
Output: it agreed the adapter was the strongest idea (anti-corruption layer, strangler-fig rollout) and argued the full stack (Postgres, Redis, queues, sockets, tracing, a Python service) was too much for the time box.
I adopted the layout and the adapter pattern, with a build / stub / document split for the rest.

**Prompt 5: language for the agent layer**
I asked whether the agent layer could be Rust instead of Python.
Output: possible, but the layer is I/O-bound and Rust is slower to write and harder to hand over. TypeScript shares the contracts package, and the boundary can stay language-neutral.
Decision: TypeScript in-process; Python or Rust documented as extraction options.

**Prompt 6: scaffold and design document**
I asked for the monorepo skeleton and a design doc that I would review before any code.
Output: workspace config and `docs/DESIGN.md` v1.

**Prompt 7: my design review (the biggest change)**
I wrote a critique of v1: the ERP integration abstraction was too optimistic, scalability claims needed qualifying, auth was incomplete, AI proposals could go stale, multi-tenancy came too late, and the deployment choice was weak. Smaller fixes: call the score "explainable priority scoring", make order codes unique under concurrency, and make `If-Match` locking atomic.
Output: design v2. `OrderRepository` and `ErpIntegrationPort` are separate, proposals are bound to actor, tenant and resource version, `tenantId` is in the model from the start, and locking is a conditional update.
All of it adopted. It is why tenant isolation, stale-proposal protection and atomic locking each have tests.

**Prompt 8: build**
I approved v2 and asked it to start building.
Output: contracts, API, auth, assistant, legacy-adapter stub, web app and Docker setup, test-first (195 tests).
I checked behaviour through the test results, the running app and the reviews of its output.

**Prompts 9 to 11: commit and push**
Claude's commit and push attempts were blocked by the permission prompt twice. I ran the git commands myself.

**Prompts 12 and 13: transcript for this log**
I asked for the session export. It wrote a script that strips system messages and tool output and redacts my email and username, and updated this section.

**Prompts 14 and 15: diagrams**
I asked for two diagrams (request flow, and assistant propose then confirm) in SuDu AI's branding. Claude installed a diagram skill I pointed it to, drew both as HTML, and exported PNGs for this README.

**Prompts 16 to 18: housekeeping**
A screenshot, a "what next" question, and this log clean-up. Prompt 18 includes my request to make the log read as less AI-driven. I declined that part, so the log keeps saying the assistant wrote most of the code.

### Where the assistant's output was wrong or had to change

- **Library versions.** The first install pulled Nest 12 (ESM-only) and TypeScript 7, which broke the CommonJS test toolchain. Fixed by pinning Nest 11 and TypeScript 5.
- **Prisma guard.** Prisma refused a `--force-reset` run from an AI session; the test database is now created from a deleted template file instead.
- **Real bug caught by a test.** Vue's `v-model` on a number input returns a number, so the form's `.trim()` crashed on submit; fixed and covered.
- **Rate-limit errors** were reported as 500 until the error filter was taught about Fastify's 4xx errors; covered by a test.
- **SQLite concurrency.** Concurrent writes timed out until the connection pool was limited to one; covered by the concurrency tests.
- **Design drift.** The v1 design doc allowed the legacy ERP to be "just another repository". My review corrected this.
