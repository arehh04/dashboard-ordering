import type { OrderStatus } from '@dashboard/contracts';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/** Status is conveyed by text AND an icon glyph, never colour alone. */
export const STATUS_STYLE: Record<OrderStatus, { glyph: string; classes: string }> = {
  PENDING: { glyph: '○', classes: 'bg-amber-50 text-amber-900 ring-amber-300' },
  IN_PROGRESS: { glyph: '◐', classes: 'bg-sky-50 text-sky-900 ring-sky-300' },
  COMPLETED: { glyph: '●', classes: 'bg-emerald-50 text-emerald-900 ring-emerald-300' },
  CANCELLED: { glyph: '✕', classes: 'bg-slate-100 text-slate-700 ring-slate-300' },
};

export function actionLabel(from: OrderStatus, to: OrderStatus, code: string): string {
  if (to === 'IN_PROGRESS') return `Start order ${code}`;
  if (to === 'COMPLETED') return `Complete order ${code}`;
  if (to === 'CANCELLED') return `Cancel order ${code}`;
  return from === 'IN_PROGRESS' ? `Move order ${code} back to pending` : `Reopen order ${code}`;
}

export function actionText(to: OrderStatus): string {
  return { IN_PROGRESS: 'Start', COMPLETED: 'Complete', CANCELLED: 'Cancel', PENDING: 'Back to pending' }[to];
}
