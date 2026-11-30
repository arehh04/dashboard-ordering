# ADR-0009: The board UI follows the lifecycle, everywhere

Status: Accepted

## Context
The UI was redesigned from a table into a Jira-style board so a first-time user understands it without training. Drag and drop makes it easy to attempt moves the business does not allow.

## Decision
Every way of moving an order (button, drag and drop, panel step, list button, Undo, assistant) asks the same `ORDER_TRANSITIONS` table. A column only lights up as a drop target if the move is legal. Cancel is never a drop target and always asks first. Undo appears only when the reverse move is itself legal, so Mark done and Cancel have none.

## Alternatives
- **Free drag, let the API reject.** Rejected: an error after a drop feels broken.
- **Undo everything by bypassing the lifecycle.** Rejected: the UI would need rules the API does not have.

## Consequences
- The mockup's "Marked done · Undo" was not built: Done is final in the API. Changing that is a business decision, not a UI one.
- Dragging has button alternatives, so keyboard and touch users lose nothing.
