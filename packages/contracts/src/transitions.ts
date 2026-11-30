import type { OrderStatus } from './order';

/** Single source of truth for the order lifecycle, used by the API (enforcement) and the UI (which buttons to offer). */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['PENDING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const nextStatuses = (from: OrderStatus): readonly OrderStatus[] => ORDER_TRANSITIONS[from];
