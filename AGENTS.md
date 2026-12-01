# AGENTS.md: working rules for AI coding assistants

This repo is built with an AI coding assistant (Claude Code) under human direction. This file is the assistant's entry point. Read it first, then the documents it points to, before proposing a change.

## What this is

A production-order module for SuDu AI's AI-native ERP: a Vue 3 board for planners, a NestJS API, shared Zod contracts, and an assistant that proposes changes for a person to confirm. See [README.md](README.md).

## Sources of truth, in order

When two of these disagree, the higher one wins and the lower one is a bug to fix.

1. [`packages/contracts`](packages/contracts/src): schemas, types, and the order lifecycle (`ORDER_TRANSITIONS`). Code, so it cannot drift.
2. [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md): every requirement, where it is built, and the test that proves it.
3. [docs/adr/](docs/adr/README.md): decisions already made. Do not quietly undo one; propose a new ADR instead.
4. [docs/DESIGN.md](docs/DESIGN.md): architecture, rules, and trade-offs.
5. [docs/API.md](docs/API.md): the HTTP contract as a reader sees it.
6. [UI.md](UI.md): the UI and UX brief. Layout, colour, wording, and interaction changes start here.

## Commands

```bash
pnpm dev                                      # API :3000 and web :5173
pnpm test                                     # contracts + api + web (unit and API)
pnpm e2e                                      # browser tests with a mocked API; screenshots in apps/e2e/screenshots
TEST_POSTGRES_URL=postgresql://postgres:test@localhost:5432/postgres pnpm --filter @dashboard/api test:postgres  # API suite on PostgreSQL
pnpm --filter @dashboard/web exec vue-tsc --noEmit
pnpm --filter @dashboard/web build
docker compose up --build                     # whole stack on :8080
```

## Rules that are not negotiable

- **Business rules live in the service layer.** Controllers and the assistant call `OrderService`. Nothing writes to the database around it.
- **Tenant comes from the token,** never from a request body or query.
- **Every status move goes through `ORDER_TRANSITIONS`.** That covers buttons, drag and drop, Undo, and the assistant alike.
- **The assistant proposes; a person confirms.** No write path skips confirm.
- **Colours come from the theme tokens** in `apps/web/src/style.css`. No raw hex values in components.
- **Status is never shown by colour alone.** Always pair colour with text or a glyph.

## How to work

1. Find the requirement in REQUIREMENTS.md, or add one if the change is new.
2. Write the failing test first, and watch it fail for the right reason.
3. Make the smallest change that passes. Keep module imports one-way (`common` imports no module).
4. Run the type check, all tests, the build, and `pnpm e2e` when a screen or interaction changed. Report the real output, including failures.
5. Update whichever of REQUIREMENTS, API, UI.md, or an ADR the change touched, in the same change.

## Stop and ask the human

- A business rule would change (for example, letting Done orders reopen).
- A decision in an ADR would be reversed.
- Anything outward-facing: commits, pushes, deploys, publishing.
- A test would be deleted or weakened to make something pass.
