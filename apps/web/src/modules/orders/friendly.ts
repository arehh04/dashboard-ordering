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
