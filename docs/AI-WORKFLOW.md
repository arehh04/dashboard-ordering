# How AI was used: spec-driven, test-first, human-gated

**Tool:** Claude Code (Anthropic's Claude), in a terminal and the desktop app, for the whole project.

**Who did what.** The assistant wrote most of the code, tests, and diagrams. On the backend the design is mine: I set the architecture and rules, reviewed the design document before any code existed and changed it, and the assistant drafted that document and wrote the code to it. On the frontend the ideas are the assistant's; my part was deciding: setting the goal, choosing between the options, rejecting what did not fit, and checking the result in the running app. I approved every commit, and I can explain and defend every part of the code. The sections below show how that split worked in practice.

## 1. The method in one picture

The assistant never worked from a bare prompt. It worked from written specs, proved each change with a test, and stopped at gates where a human decision was needed.

```mermaid
flowchart LR
    B[Brief] --> R[REQUIREMENTS.md<br/>numbered, traceable]
    R --> D[DESIGN.md v1]
    D --> H1{{Human design review}}
    H1 -->|7 changes| D2[DESIGN.md v2 + ADRs]
    D2 --> T[Failing test]
    T --> C[Smallest code change]
    C --> V[Type check, all tests,<br/>build, browser check]
    V --> H2{{Human review<br/>and commit}}
    H2 --> U[Docs updated in<br/>the same change]
    U -.next change.-> T
```

## 2. The spec stack: what the assistant reads

These files are the context the assistant works from. [AGENTS.md](../AGENTS.md) (loaded automatically through `CLAUDE.md`) tells it the order of authority and the rules it must not break.

| File | Role for the assistant | When it was written |
|---|---|---|
| [AGENTS.md](../AGENTS.md) | Entry point: sources of truth, commands, non-negotiable rules, when to stop and ask | Consolidated at the end of the build from the rules used throughout |
| [REQUIREMENTS.md](REQUIREMENTS.md) | What must be true, and the test that proves each item | Consolidated at the end from the brief and DESIGN.md §17; kept current from now on |
| [DESIGN.md](DESIGN.md) | Architecture, rules, trade-offs | **Before any code**, then revised after my review (v2) |
| [adr/](adr/README.md) | Decisions not to undo without a new record | Written at the end from decisions made during the build |
| [API.md](API.md) | The HTTP contract in readable form | Consolidated at the end from the contracts package |
| [UI.md](../UI.md) | The UI and UX brief | **Mid-build**, before the board redesign; every UI change since started from it |
| [`packages/contracts`](../packages/contracts/src) | The executable spec: schemas and lifecycle | From the first commit |

To be clear about timing: DESIGN.md and UI.md drove the work while it happened. The other documents were written near the end to make the same rules explicit and checkable. From now on they are the inputs for every change, not a summary written after it.

## 3. Practices that made the AI output trustworthy

| Practice | What it looks like here |
|---|---|
| **Design before code, reviewed by a person** | DESIGN.md v1 was reviewed by me before any code. My review changed several things, listed in section 4. |
| **Test-first** | Most features started as a failing test that was watched to fail. Examples: the board's drag and drop rules, the server-side summary, the order panel. The README's testing section lists two bugs this caught before a browser ever saw them. |
| **One source of truth the AI cannot drift from** | Validation and the lifecycle live in `packages/contracts`. When the assistant built drag and drop, it reused `ORDER_TRANSITIONS` instead of inventing UI rules. |
| **Evidence before claims** | "Done" meant type check, the full test suite, and the build were run and their output read. UI work is covered by browser tests with screenshots of each step, and the same checks run in CI. Where something was not verified, the report said so. |
| **Visual options before building** | For the UI redesign the assistant produced a mockup canvas with three themes and three UX approaches. I chose the Fresh theme, and only that was built. |
| **Human gates** | The assistant could not commit, push, or deploy on its own. I approved or ran each one. |
| **Audit against the brief** | Before submission the assistant audited the repo against SuDu's seven criteria. That audit found and fixed a real scaling bug (section 5). |

## 4. Decisions I made, and what the AI did with them

| Topic | The AI's first answer | My decision | Result |
|---|---|---|---|
| Scope | Lots of AI features | No "AI everywhere": an explainable score plus an assistant that must ask first | [ADR-0003](adr/0003-assistant-propose-then-confirm.md), [ADR-0006](adr/0006-explainable-priority-not-ml.md) |
| Existing ERP | Not considered | SuDu's customers already run an ERP: adapt to it, do not replace it | [ADR-0007](adr/0007-erp-adapter-not-repository.md) |
| ERP abstraction | Legacy ERP as "just another repository" | Rejected in my design review: it is an external system with its own rules | Two ports; strangler-fig rollout |
| Agent language | Asked about Rust | TypeScript in-process; Python or Rust only for a future extracted worker | Shared contracts, one runtime |
| Tenancy | Planned for later | Multi-tenant from day one | [ADR-0004](adr/0004-multi-tenant-from-day-one.md), isolation tests |
| AI proposals | Could go stale | Bind each proposal to actor, tenant, and order version | `409 STALE_PROPOSAL`, tested |
| Concurrency | Read-then-write version check | Atomic compare-and-set | [ADR-0005](adr/0005-optimistic-locking-with-if-match.md), concurrency test |
| UI | A standard ERP table | "Easy to use, not a standard ERP" → board, plain words, assistant first | [UI.md](../UI.md), [ADR-0009](adr/0009-board-follows-the-lifecycle.md) |
| Undo after Done | The mockup showed it | Not built: Done is final in the API, and changing that is a business decision | Undo only where the lifecycle allows |

## 5. Where the AI was wrong, and how it was caught

| What went wrong | How it was caught | Fix |
|---|---|---|
| Installed Nest 12 (ESM only) and TypeScript 7, which broke the test toolchain | Tests would not run | Pinned Nest 11 and TypeScript 5 |
| Number inputs crashed the form (`.trim()` on a number) | A failing test | Fixed and covered |
| Rate-limit errors were reported as 500 | A failing test | Error filter handles Fastify 4xx |
| SQLite writes timed out under concurrency | The concurrency tests | One-connection pool |
| An import cycle between `common` and `users` | Drawing the dependency graph | `AuthGuard` moved into `users` |
| The progress strip counted only the 100 loaded orders, so it would be wrong for bigger tenants | Audit against the scalability criterion | Server-side `GET /orders/summary` ([ADR-0008](adr/0008-server-side-summary.md)) |
| A test helper returned a function from `beforeEach`, which Vitest runs as teardown, so tests failed after passing | The test run | Block body, with a comment explaining why |
| The mockup promised Undo after Mark done | Checking the mockup against the lifecycle | Not built, and recorded in ADR-0009 |
| Escape stopped closing the order panel after Mark done, because the focused button disappeared and the key handler lived on the panel | The Playwright browser suite (a real keyboard in a real browser); every unit test had passed | Failing unit test first, then one document-level listener that leaves Escape to an open dialog |