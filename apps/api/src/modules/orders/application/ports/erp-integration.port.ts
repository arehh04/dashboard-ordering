import type { OrderStatus } from '@dashboard/contracts';

export interface ExternalOrder {
  externalRef: string;
  productName: string;
  quantity: number;
  dueDate: string;
  status: OrderStatus;
}

export interface RejectedExternalOrder {
  externalRef: string;
  reason: string;
}

/**
 * Boundary to an external ERP that has its own order lifecycle, identifiers and validation.
 * Deliberately NOT an OrderRepository: it cannot promise the same transactional or lifecycle guarantees.
 */
export abstract class ErpIntegrationPort {
  abstract fetchOrders(): Promise<{ orders: ExternalOrder[]; rejected: RejectedExternalOrder[] }>;
  abstract pushStatus(externalRef: string, status: OrderStatus): Promise<void>;
}
