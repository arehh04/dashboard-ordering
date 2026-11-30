import type { OrderSource, OrderStatus, OrderSummary } from '@dashboard/contracts';
import { Order, OrderEventRecord } from '../../domain/order.entity';

export interface Actor {
  id: string;
  type: 'USER' | 'AGENT';
}

export interface NewOrder {
  productName: string;
  quantity: number;
  dueDate: string;
  source: OrderSource;
}

export interface ListParams {
  status?: OrderStatus;
  q?: string;
  sort: 'dueDate' | '-dueDate' | 'createdAt' | '-createdAt';
  skip: number;
  take: number;
}

/** Dates are ISO `YYYY-MM-DD`; `soonUntil` is the last day that still counts as "due soon". */
export interface SummaryWindow {
  today: string;
  soonUntil: string;
}

export type SummaryCounts = Omit<OrderSummary, 'total'>;

/**
 * How WE persist orders. Every method is tenant-scoped; an id from another tenant is "not found".
 * Abstract class (not interface) so it doubles as the Nest injection token.
 * The legacy ERP is NOT an implementation of this: see ErpIntegrationPort.
 */
export abstract class OrderRepository {
  /** Allocates the next per-tenant code and writes the CREATED event in one transaction. */
  abstract create(tenantId: string, input: NewOrder, actor: Actor): Promise<Order>;
  abstract findById(tenantId: string, id: string): Promise<Order | null>;
  abstract list(tenantId: string, params: ListParams): Promise<{ items: Order[]; total: number }>;
  /**
   * Atomic compare-and-set on `version`, and writes the STATUS_CHANGED event in the same transaction.
   * Returns null when the order does not exist for this tenant OR the version no longer matches.
   */
  abstract updateStatus(tenantId: string, id: string, expectedVersion: number, to: OrderStatus, actor: Actor): Promise<Order | null>;
  abstract listEvents(tenantId: string, orderId: string): Promise<OrderEventRecord[]>;
  /** Aggregate counts for one tenant, computed by the store (indexed counts), never by loading rows. */
  abstract summarize(tenantId: string, window: SummaryWindow): Promise<SummaryCounts>;
}
