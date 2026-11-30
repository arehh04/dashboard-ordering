# API reference

Base path `/api`. JSON in and out. Every endpoint except `POST /auth/login` and `GET /health` needs `Authorization: Bearer <token>`.

The request and response types below are the real ones: they live in [`packages/contracts`](../packages/contracts/src) as Zod schemas and TypeScript types, and both the web app and the API import them. If this page and the contracts package ever disagree, the package is right and this page is a bug.

## Contents

- [Conventions](#conventions)
- [Auth](#auth): login, health
- [Orders](#orders): list, create, get, change status, summary, history
- [Assistant](#assistant): propose, confirm
- [Errors](#errors)
- [Try it with curl](#try-it-with-curl)

## Conventions

| Topic | Rule |
|---|---|
| Tenant | Always taken from the token. Never sent in a body or query. An id from another tenant behaves exactly like an unknown id (`404`). |
| Roles | `viewer` can read. `manager` can also create, change status and use the assistant. The UI hides buttons, but the server is the control. |
| Dates | Due dates are calendar dates, `YYYY-MM-DD`. Timestamps are ISO 8601 UTC. |
| Concurrency | Status changes need `If-Match: <version>` (the order's `version` you last saw). A stale version gets `409 VERSION_CONFLICT`. |
| Paging | `page` from 1, `pageSize` from 1 to 100. The response includes `total`. |

## Auth

### `POST /auth/login` (public)

```json
{ "email": "manager@acme.test", "password": "Passw0rd!demo" }
```

`200`:

```json
{ "accessToken": "eyJ…", "expiresInSeconds": 900, "user": { "id": "…", "email": "manager@acme.test", "role": "manager", "tenantId": "…" } }
```

Wrong email or password both give the same `401` (no account probing). Repeated failures give `429 RATE_LIMITED`.

### `GET /health` (public)

`200 { "status": "ok" }`. Used by Docker and Render health checks.

## Orders

### `GET /orders` (viewer, manager)

Query (all optional):

| Param | Values | Default |
|---|---|---|
| `status` | `PENDING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` | all |
| `q` | text, matches product name or order code | none |
| `sort` | `priority`, `dueDate`, `-dueDate`, `createdAt`, `-createdAt` | `-createdAt` |
| `page`, `pageSize` | integers; `pageSize` at most 100 | `1`, `20` |

`200`:

```json
{
  "data": [
    {
      "id": "6f1c…", "code": "PO-000014", "productName": "Steel brackets", "quantity": 200,
      "dueDate": "2030-06-12", "status": "PENDING", "version": 1, "source": "MANUAL",
      "createdAt": "2030-06-01T09:00:00.000Z", "updatedAt": "2030-06-01T09:00:00.000Z",
      "priority": { "score": 82, "reasons": ["Due in 2 days", "Quantity 200 is high"] }
    }
  ],
  "page": 1, "pageSize": 20, "total": 37
}
```

`priority` is computed on read and explained in words ([ADR-0006](adr/0006-explainable-priority-not-ml.md)).

### `POST /orders` (manager)

```json
{ "productName": "Steel brackets", "quantity": 200, "dueDate": "2030-06-20" }
```

Rules: product 1 to 120 characters (trimmed); quantity a whole number from 1 to 1,000,000; due date a real calendar date, not in the past. `201` returns the new order, status `PENDING`, version `1`, with a code like `PO-000015` that is unique per tenant even under concurrent creates.

### `GET /orders/:id` (viewer, manager)

`200` with one order, or `404`.

### `PATCH /orders/:id` (manager)

Header `If-Match: 3`. Body:

```json
{ "status": "IN_PROGRESS" }
```

Legal moves only:

```
PENDING ⇄ IN_PROGRESS → COMPLETED
PENDING, IN_PROGRESS → CANCELLED
```

`200` returns the order with `version` + 1. The change and its audit event are written in one transaction. Errors: `409 INVALID_TRANSITION` (illegal move), `409 VERSION_CONFLICT` (someone changed it first), `400` if `If-Match` is missing.

### `GET /orders/summary` (viewer, manager)

Tenant-wide counts for the progress strip. Computed in the database with indexed counts, so it is correct however many orders exist and is not affected by paging or filters ([ADR-0008](adr/0008-server-side-summary.md)).

```json
{
  "total": 9,
  "byStatus": { "PENDING": 5, "IN_PROGRESS": 2, "COMPLETED": 2, "CANCELLED": 1 },
  "bySource": { "MANUAL": 8, "AGENT": 2, "LEGACY_SYNC": 0 },
  "due": { "overdue": 1, "today": 0, "soon": 2, "onTrack": 4 }
}
```

- `total` leaves out cancelled orders.
- `due` counts open orders only (`PENDING`, `IN_PROGRESS`). `soon` means due in 1 to 2 days. Finished orders are never late.
- `bySource.AGENT` is how many orders the assistant created: the automation measure.

### `GET /orders/:id/events` (viewer, manager)

The audit trail, oldest first.

```json
[
  { "id": "…", "orderId": "…", "type": "CREATED", "fromStatus": null, "toStatus": "PENDING", "actorId": "…", "actorType": "USER", "at": "2030-06-01T09:00:00.000Z" },
  { "id": "…", "orderId": "…", "type": "STATUS_CHANGED", "fromStatus": "PENDING", "toStatus": "IN_PROGRESS", "actorId": "…", "actorType": "AGENT", "at": "2030-06-02T10:15:00.000Z" }
]
```

## Assistant

The assistant never writes on its own. It proposes; a person confirms ([ADR-0003](adr/0003-assistant-propose-then-confirm.md)).

### `POST /agent/propose` (manager)

```json
{ "text": "Create an order for 200 steel brackets due Friday" }
```

`200`, and nothing is written to orders:

```json
{ "id": "3b9e…", "action": "create_order", "summary": "Create order: 200 × steel brackets, due 2030-06-06", "payload": { "productName": "steel brackets", "quantity": 200, "dueDate": "2030-06-06" }, "expiresAt": "2030-06-02T09:05:00.000Z" }
```

`action` is one of the tool names in `AGENT_TOOLS`: `create_order` or `update_order_status`. The model's output is checked against the same Zod schemas as a human request.

### `POST /agent/confirm` (manager)

```json
{ "proposalId": "3b9e…" }
```

`200 { "order": { … } }`. Refused unless all of these hold: same tenant, same person who proposed it, not expired (5 minutes), not used before, and for status changes the order's version has not moved since (`409 STALE_PROPOSAL`). Permissions are checked again at confirm time.

## Errors

Every error has one shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Validation failed", "details": [{ "path": "quantity", "message": "must be greater than 0" }] } }
```

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Bad input, malformed JSON, missing `If-Match` |
| 401 | `UNAUTHENTICATED` | Missing, invalid or expired token; wrong password |
| 403 | `FORBIDDEN` | Role not allowed |
| 404 | `NOT_FOUND` | Unknown order, or one that belongs to another tenant |
| 409 | `INVALID_TRANSITION` | Move not allowed by the lifecycle |
| 409 | `VERSION_CONFLICT` | `If-Match` is stale |
| 409 | `STALE_PROPOSAL` | The order changed after the assistant proposed |
| 429 | `RATE_LIMITED` | Too many login attempts |
| 500 | `INTERNAL` | Unexpected; details are logged, never returned |

## Try it with curl

With the API running on port 3000 (`pnpm dev`):

```bash
TOKEN=$(curl -s localhost:3000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"manager@acme.test","password":"Passw0rd!demo"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')

curl -s localhost:3000/api/orders/summary -H "authorization: Bearer $TOKEN"
curl -s "localhost:3000/api/orders?sort=priority&pageSize=5" -H "authorization: Bearer $TOKEN"
```
