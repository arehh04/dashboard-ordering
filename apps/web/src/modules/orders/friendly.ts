import { nextStatuses, type OrderStatus } from '@dashboard/contracts';

const DAY_MS = 86_400_000;

/** Today's calendar date in the viewer's timezone (YYYY-MM-DD). */
export const localToday = (now = new Date()): string => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Whole calendar days from `today` to `dueDate`; negative when overdue. */
export const daysUntil = (dueDate: string, today = localToday()): number => Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);

export function dueText(dueDate: string, today = localToday()): string {
  const d = daysUntil(dueDate, today);
  if (d < 0) return `${-d} day${d === -1 ? '' : 's'} overdue`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `Due in ${d} days`;
}

export type Urgency = 'Urgent' | 'Soon' | 'Normal';
export const urgencyOf = (score: number): Urgency => (score >= 75 ? 'Urgent' : score >= 50 ? 'Soon' : 'Normal');

/** One place for how urgency looks: a text glyph (never colour alone) plus theme classes. */
export const URGENCY_STYLE: Record<Urgency, { glyph: string; classes: string }> = {
  Urgent: { glyph: '▲', classes: 'bg-danger-tint text-danger' },
  Soon: { glyph: '●', classes: 'bg-warn-tint text-warn' },
  Normal: { glyph: '○', classes: 'bg-brand-tint text-brand-dark' },
};

/** Due-line emphasis: red when late, amber within 2 days, quiet otherwise or once the order is closed. */
export const dueTone = (days: number, closed: boolean): string =>
  closed ? 'text-ink-soft' : days < 0 ? 'font-semibold text-danger' : days <= 2 ? 'font-semibold text-warn' : 'text-ink-soft';

/** Board columns use everyday words; the API statuses stay unchanged. */
export const BOARD_COLUMNS: ReadonlyArray<{ status: OrderStatus; title: string; empty: string }> = [
  { status: 'PENDING', title: 'To do', empty: 'Nothing waiting. New orders land here.' },
  { status: 'IN_PROGRESS', title: 'Doing', empty: 'Nothing in progress. Start an order from To do.' },
  { status: 'COMPLETED', title: 'Done', empty: 'Finished orders show up here.' },
];

export interface CardAction {
  to: OrderStatus;
  text: string;
}

export function primaryAction(status: OrderStatus): CardAction | null {
  if (status === 'PENDING') return { to: 'IN_PROGRESS', text: 'Start' };
  if (status === 'IN_PROGRESS') return { to: 'COMPLETED', text: 'Mark done' };
  return null;
}

const SECONDARY_TEXT: Record<OrderStatus, string> = {
  PENDING: 'Move back to To do',
  IN_PROGRESS: 'Start',
  COMPLETED: 'Mark done',
  CANCELLED: 'Cancel order',
};

export function secondaryActions(status: OrderStatus): CardAction[] {
  const primary = primaryAction(status)?.to;
  return nextStatuses(status)
    .filter((to) => to !== primary)
    .map((to) => ({ to, text: SECONDARY_TEXT[to] }));
}

/** Dragging, steps and buttons all obey the same lifecycle rules as the API. */
export const canMove = (from: OrderStatus, to: OrderStatus): boolean => nextStatuses(from).includes(to);

/** The status to go back to if the person taps Undo, or null when the lifecycle forbids it (done and cancelled are final). */
export const undoTarget = (from: OrderStatus, to: OrderStatus): OrderStatus | null => (canMove(to, from) ? from : null);

export function moveMessage(name: string, to: OrderStatus): string {
  if (to === 'IN_PROGRESS') return `${name} moved to Doing`;
  if (to === 'PENDING') return `${name} moved back to To do`;
  if (to === 'COMPLETED') return `${name} marked done`;
  return `${name} cancelled`;
}
