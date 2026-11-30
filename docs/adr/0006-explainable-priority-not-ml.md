# ADR-0006: Explainable priority score, not machine learning

Status: Accepted

## Context
Planners need to know what to run next. A black-box score would not be trusted on a shop floor, and there is no historical data to train on.

## Decision
A pure, tested function: `score = round(100 × (0.6 × urgency + 0.4 × size))`, returned with reasons in words ("Due in 2 days", "Quantity 850 is high"). It is called a heuristic, never AI.

## Alternatives
- **An ML model.** Rejected for now: no data, no explainability. This score is the baseline a model would have to beat.

## Consequences
- The UI turns it into Urgent / Soon / Normal, and the panel shows "Why is it Urgent?".
- Weights are assumptions to tune with SuDu's planners.
- Sorting by priority scores up to 5,000 rows in memory; at scale it must become a stored, indexed column.
