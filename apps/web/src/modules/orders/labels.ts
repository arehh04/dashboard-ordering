import type { OrderStatus } from '@dashboard/contracts';

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: 'To do',
  IN_PROGRESS: 'Doing',
  COMPLETED: 'Done',
  CANCELLED: 'Cancelled',
};

/** Same words as the board columns. Status is conveyed by text AND an icon glyph, never colour alone. */
export const STATUS_STYLE: Record<OrderStatus, { glyph: string; classes: string }> = {
  PENDING: { glyph: '○', classes: 'bg-card text-ink ring-line' },
  IN_PROGRESS: { glyph: '◐', classes: 'bg-brand-tint text-brand-dark ring-brand/30' },
  COMPLETED: { glyph: '●', classes: 'bg-brand text-white ring-brand' },
  CANCELLED: { glyph: '✕', classes: 'bg-paper text-ink-soft ring-line' },
};

export function actionLabel(from: OrderStatus, to: OrderStatus, code: string): string {
  if (to === 'IN_PROGRESS') return `Start order ${code}`;
  if (to === 'COMPLETED') return `Mark order ${code} done`;
  if (to === 'CANCELLED') return `Cancel order ${code}`;
  return from === 'IN_PROGRESS' ? `Move order ${code} back to To do` : `Reopen order ${code}`;
}

export function actionText(to: OrderStatus): string {
  return { IN_PROGRESS: 'Start', COMPLETED: 'Mark done', CANCELLED: 'Cancel', PENDING: 'Back to To do' }[to];
}
