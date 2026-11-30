# ADR-0002: Shared Zod contracts are the single source of truth

Status: Accepted

## Context
The browser form, the API, and the assistant's tools all decide what a valid order is. Three copies of that rule drift apart.

## Decision
Zod schemas, DTO types, and the status transition table live in `packages/contracts`. The API parses every request with them; the web form validates with them; the assistant's model output is checked against them; the board asks them which moves are legal.

## Alternatives
- **OpenAPI-first with generated clients.** Good for many consumers; heavier than needed for one web app and one API.
- **Separate validation on each side.** Rejected: drift.

## Consequences
- Changing a rule is one edit, and both sides fail to compile if they disagree.
- The contracts package is also the seam for a future Python or Rust agent worker (the schemas are plain data).
