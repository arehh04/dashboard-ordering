# UI.md: how the interface is designed

This file is the design brief for `apps/web`. Edit it to change the direction (layout, colour, UX, wording). Then ask for the change to be made to match. The code is the implementation; this file is the intent. Where the two disagree, this file wins and the code gets fixed.

Last aligned with the code: first friendly-UI pass (board, assistant-first, New order dialog).

---

## 1. Goal

An ERP a shop-floor planner can use without training. It must not feel like a standard ERP (dense table, grey chrome, a form permanently bolted to the page, status dropdowns on every row).

Principles, in priority order:

1. **Say what needs attention first.** The page opens with how many orders are overdue or due soon.
2. **One obvious next step per order.** Each card has one primary button. Everything else is behind "More".
3. **Plain words, not system words.** "To do / Doing / Done", "Due tomorrow", "Urgent", not "PENDING", "2025-12-04", "priority 82".
4. **Talk first, click second.** The assistant box is the front door. It always shows what it is about to do and waits for Confirm.
5. **Never lose the power view.** The List view keeps the full table, filters, sort and paging.
6. **Accessible by default.** Keyboard, screen reader, reduced motion, and no colour-only signals.

Audience: production planners and floor leads (editors), managers, and read-only viewers. Mostly desktop, but must work on a phone at 390px.

## 2. Page layout (top to bottom)

| # | Block | Notes |
|---|---|---|
| 1 | Header | Logo tile "S", "SuDu Orders / Production planning", **+ New order** (editors only), email and role (hidden on small screens), Sign out |
| 2 | Greeting | "Good morning, name". The name is the part of the email before `@`. Below it, a one-line summary |
| 3 | Assistant | "What do you need done?" box. Viewers see a read-only message instead |
| 4 | Toolbar | Search, "Show cancelled" (board only), status and sort selects (list only), Board/List toggle |
| 5 | Orders | Board (default) or List with paging |
| 6 | Dialog | New order form in a native `<dialog>` |

Content width: single column, comfortable margins. The board is 3 columns from `md`, 4 when "Show cancelled" is on at `xl`, and stacks to 1 column on a phone.

## 3. Colour

Tokens live in `apps/web/src/style.css` under `@theme`. Change a hex there and the whole app follows. Never hard-code hex values in components.

| Token | Hex | Used for |
|---|---|---|
| `paper` | `#fffbf5` | Page background (warm cream) |
| `card` | `#ffffff` | Cards, dialog, inputs on paper |
| `ink` | `#06390c` | Main text |
| `ink-soft` | `#3f5e48` | Secondary text, labels, counts |
| `line` | `#e8e0d0` | Borders and dividers |
| `brand` | `#047857` | Primary buttons, focus ring, links |
| `brand-dark` | `#065f46` | Button hover, success text |
| `brand-tint` | `#e6f3ec` | Column background, assistant proposal, Normal chip |
| `warn` / `warn-tint` | `#b45309` / `#fef3c7` | Soon chip, due within 2 days |
| `danger` / `danger-tint` | `#b42318` / `#fee4e2` | Urgent chip, overdue, errors, Cancel |

Rules:
- The palette follows SuDu AI's own: cream paper, deep green ink, emerald accent.
- Green is the only action colour. Amber and red only mean "time pressure" or "error".
- Text on tints must stay at WCAG AA contrast (4.5:1). Check any new pair before adding it.
- Status is never colour-only. Chips carry text and a glyph (▲ Urgent, ● Soon, ○ Normal).

## 4. Typography

- Font: **Figtree** (Google Fonts link in `apps/web/index.html`), with system sans fallback.
- Greeting: `text-3xl`, bold. Section titles: `text-lg`, semibold. Card title: `text-base`, semibold. Meta text: `text-sm` or `text-xs` in `ink-soft`.
- Order codes (`PO-000012`) use the monospace stack at `text-xs`.
- Numbers in cards use tabular figures so quantities line up.
- Body text never goes below 14px except codes, chips and column counts.

## 5. Components

### Assistant box (`AgentBox.vue`)
- Heading "What do you need done?" with a one-line promise: nothing changes until you confirm.
- Single text area. Enter sends, Shift+Enter adds a new line. Button reads "Ask", or "Thinking…" while busy.
- Two example chips appear while the box is empty. Clicking one fills the text.
- Result is a green **"I'm about to…"** card with the plain-English summary, **Confirm** and **Not now**.
- After Confirm: a success line ("Done: … (PO-000010).") and the board refreshes.
- Errors show in a red alert. A proposal can be used once.
- Test hooks to keep: `textarea`, `form`, `button[data-action="confirm"|"dismiss"]`, `[role=status]`, `[role=alert]`.

### Order card (`OrderCard.vue`)
- Top row: order code left, urgency chip right. Closed orders show "Finished" or "Cancelled" instead of a chip.
- Product name, then "N pcs", then the due line.
- Due line colour: red and bold when overdue, amber and bold at 2 days or less, grey otherwise. Closed orders say "Was due 4 Dec".
- Small grey "why" line holds the non-date priority reasons, such as a large quantity. Due-date reasons are removed so the date is not shown twice.
- One primary button: **Start** (To do) or **Mark done** (Doing). Full-width, 40px tall.
- **More** menu holds the rest: Move back to To do, Cancel order (red). Esc closes it.
- Viewers and closed orders show no buttons.

### Board (`OrderBoard.vue`)
- Columns: **To do**, **Doing**, **Done**, with a count badge. Optional **Cancelled** column.
- Each empty column has a friendly sentence, not a blank space.
- Up to 100 orders load. Cards inside a column follow the API priority order.

### New order dialog (`NewOrderDialog.vue` and `OrderForm.vue`)
- Native `<dialog>` opened with `showModal`, so focus is trapped and Esc closes it.
- Focus lands on Product name. A Close button sits at the bottom.

### List view (`OrderTable.vue`)
- The original data table with status filter, sort, search and Previous/Next paging (10 per page).
- Only for people who want to scan or sort many rows.

## 6. Wording rules

| Don't say | Say |
|---|---|
| PENDING / IN_PROGRESS / COMPLETED | To do / Doing / Done |
| 2025-12-04 | Due in 3 days, Due tomorrow, Due today, 2 days overdue |
| Priority score 82 | Urgent (75 and up), Soon (50 to 74), Normal (below 50) |
| Submit / Execute | Ask, Confirm, Start, Mark done |
| Error 422 | A sentence that says what to fix |

Tone: short, calm, second person. No exclamation marks. No jargon. Thresholds for urgency live in `friendly.ts` (`urgencyOf`).

## 7. Interaction and motion

- Hover on cards lifts them 1px with a soft shadow. This is switched off when `prefers-reduced-motion: reduce`.
- Buttons show a clear focus ring (`focus-visible`, brand green, 2px offset).
- Touch targets are at least 40px (primary buttons 44 to 48px).
- Actions on a card dim the card while saving and set `aria-busy`.
- No auto-moving or auto-refreshing content, other than the board reloading after a confirmed action.

## 8. Accessibility checklist (keep true on every change)

- Everything works with the keyboard alone. Tab order follows the visual order.
- Each control has a visible label or an `aria-label` that names the order, such as "Start Steel brackets (PO-000012)".
- The greeting summary is `aria-live="polite"`. Errors use `role="alert"`.
- Colour is never the only signal (glyphs, text and position back it up).
- Works at 200% zoom and at 390px width with no horizontal scroll.

## 9. Role behaviour

| Role | Sees | Cannot |
|---|---|---|
| Editor | Everything, assistant, New order, card buttons | n/a |
| Viewer | Board and list | Create, move or cancel. The assistant is replaced by a read-only note |

## 10. Open ideas (not built yet, edit freely)

- [ ] Drag cards between columns
- [ ] Paging or filters on the board past 100 orders
- [ ] Dark theme (tokens are ready: swap values under a `.dark` or media query)
- [ ] Sticky summary bar when scrolling
- [ ] Undo toast after Mark done or Cancel
- [ ] Voice input for the assistant
- [ ] Screenshots in the README after the design settles

## 11. How to change the design

1. Edit this file (layout, colours, words, behaviour).
2. Ask: "read UI.md and apply it".
3. Colour changes go in `style.css` tokens. Wording and thresholds go in `friendly.ts`. Layout goes in `OrdersPage.vue` and the card or board components.
4. Run the web checks before committing:

```bash
pnpm --filter @dashboard/web exec vue-tsc --noEmit
pnpm --filter @dashboard/web exec vitest run
pnpm --filter @dashboard/web build
```

Behaviour that tests lock in (change the test deliberately if the design changes): one primary action per card, no duplicate due text, closed orders never read "overdue", viewers see no buttons, the board loads 100 and the list pages at 10.
