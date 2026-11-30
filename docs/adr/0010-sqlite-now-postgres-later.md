# ADR-0010: SQLite for the demo, PostgreSQL as a migration project

Status: Accepted

## Context
Reviewers must run the project with one command and no services to install.

## Decision
Prisma on SQLite, one connection (SQLite serialises writers; more connections caused lock timeouts under the concurrency tests). PostgreSQL is the production target.

## Consequences
- Zero setup, real SQL and constraints, and the repository contract suite runs against a real database.
- Moving to PostgreSQL is a project, not a setting: regenerate migrations, review type and locking differences, run the full suite against Postgres in CI, then add pooling and keyset pagination.
