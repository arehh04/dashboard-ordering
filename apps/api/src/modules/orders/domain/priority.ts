import type { OrderStatus, Priority } from '@dashboard/contracts';

/** Tunable assumptions. See docs/DESIGN.md section 9. */
export const HORIZON_DAYS = 30;
export const QTY_CAP = 1000;
const URGENCY_WEIGHT = 0.6;
const SIZE_WEIGHT = 0.4;
const HIGH_QUANTITY_RATIO = 0.5;

const MS_PER_DAY = 86_400_000;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

function daysUntil(dueDate: string, now: Date): number {
  const due = Date.parse(`${dueDate}T00:00:00.000Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((due - today) / MS_PER_DAY);
}

/**
 * Explainable priority: a transparent heuristic, not machine learning.
 * Closer due date and larger quantity both raise the score.
 */
export function computePriority(
  order: { quantity: number; dueDate: string; status: OrderStatus },
  now: Date,
): Priority {
  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    return { score: 0, reasons: ['Order is closed'] };
  }

  const days = daysUntil(order.dueDate, now);
  const urgency = clamp01(1 - days / HORIZON_DAYS);
  const size = clamp01(order.quantity / QTY_CAP);
  const score = Math.round(100 * (URGENCY_WEIGHT * urgency + SIZE_WEIGHT * size));

  const reasons: string[] = [];
  if (days < 0) reasons.push(`Overdue by ${plural(-days)}`);
  else if (days === 0) reasons.push('Due today');
  else reasons.push(`Due in ${plural(days)}`);
  if (size >= HIGH_QUANTITY_RATIO) reasons.push(`Quantity ${order.quantity} is high`);

  return { score, reasons };
}
