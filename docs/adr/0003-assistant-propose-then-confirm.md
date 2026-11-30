# ADR-0003: Assistant proposes, a person confirms

Status: Accepted

## Context
SuDu sells AI agents that run ERP work. An agent that writes directly to production orders can act on a misread instruction, or on prompt injection from an email or WhatsApp message.

## Decision
`POST /agent/propose` turns text into a validated tool call and stores a proposal; nothing else is written. `POST /agent/confirm` executes it through the same `OrderService` a human uses. A proposal is bound to tenant, person, and the order's version, expires in 5 minutes, and can be used once.

## Alternatives
- **Agent writes directly.** Rejected: no human in the loop for a write.
- **A separate "agent" code path with its own rules.** Rejected: two rule sets.

## Consequences
- The assistant can never do more than the person using it.
- Every assistant change is in the audit trail as `actorType: AGENT`, and counted in the summary's `bySource.AGENT`: the measure of how much routine work is automated.
- The model is a deterministic mock in the demo; `ModelProvider` is where an LLM plugs in. Its output stays untrusted input either way.
