import { z } from 'zod';

export const ORDER_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const ORDER_SOURCES = ['MANUAL', 'AGENT', 'LEGACY_SYNC'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const MAX_QUANTITY = 1_000_000;
export const MAX_PAGE_SIZE = 100;

/** A real calendar date in YYYY-MM-DD form (rejects 2030-02-30). */
export const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'must be a valid date in YYYY-MM-DD format');

export const createOrderSchema = z.object({
  productName: z.string().trim().min(1, 'is required').max(120, 'must be at most 120 characters'),
  quantity: z
    .number({ error: 'must be a number' })
    .int('must be a whole number')
    .min(1, 'must be greater than 0')
    .max(MAX_QUANTITY, `must be at most ${MAX_QUANTITY.toLocaleString('en')}`),
  dueDate: isoDateSchema,
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const changeStatusSchema = z.object({ status: orderStatusSchema });
export type ChangeStatusInput = z.infer<typeof changeStatusSchema>;

export const listOrdersQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  sort: z.enum(['dueDate', '-dueDate', 'createdAt', '-createdAt', 'priority']).default('-createdAt'),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export interface Priority {
  score: number;
  reasons: string[];
}

export interface OrderDto {
  id: string;
  code: string;
  productName: string;
  quantity: number;
  dueDate: string;
  status: OrderStatus;
  version: number;
  source: OrderSource;
  createdAt: string;
  updatedAt: string;
  priority: Priority;
}

/** Tenant-wide counts for the progress strip. Computed in the database, so it stays right past one page of orders. */
export interface OrderSummary {
  /** All orders except cancelled ones. */
  total: number;
  byStatus: Record<OrderStatus, number>;
  bySource: Record<OrderSource, number>;
  /** Open orders only (pending or in progress); `soon` means due in 1 to 2 days. */
  due: { overdue: number; today: number; soon: number; onTrack: number };
}

export interface OrderPage {
  data: OrderDto[];
  page: number;
  pageSize: number;
  total: number;
}

export interface OrderEventDto {
  id: string;
  orderId: string;
  type: 'CREATED' | 'STATUS_CHANGED';
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorId: string;
  actorType: 'USER' | 'AGENT';
  at: string;
}
