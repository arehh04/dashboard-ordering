# ADR-0010: SQLite for the demo, PostgreSQL as a migration project

Status: Accepted

## Context
Reviewers must run the project with one command and no services to install.

## Decision
Prisma on SQLite, one connection (SQLite serialises writers; more connections caused lock timeouts under the concurrency tests). PostgreSQL is the production target.

## Consequences
- Zero setup, real SQL and constraints, and the repository contract suite runs against a real database.
- Moving to PostgreSQL is a project, not a setting: generate migrations (the schema is applied with `prisma db push` today), review type and locking differences, then add pooling and keyset pagination.

## Update: the API suite runs on PostgreSQL in CI
The whole API suite, including the repository contract and the concurrency tests, now also runs against PostgreSQL 16 in CI (`pnpm --filter @dashboard/api test:postgres`). The Prisma provider is fixed in the schema file, so the script derives a PostgreSQL copy of it and generates a client from that.

The first run found one real difference: text search was case-sensitive on PostgreSQL but not on SQLite. It is fixed with an explicit `caseInsensitiveSearch` option on the repository, chosen from the database URL. Everything else passed unchanged, including unique codes under 20 concurrent creates and exactly one winner of two concurrent updates.

Still open: the demo, Docker and Render run on SQLite; there are no generated migrations; pooling and keyset pagination are not built.
