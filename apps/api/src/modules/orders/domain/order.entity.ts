import type { OrderSource, OrderStatus } from '@dashboard/contracts';

export interface Order {
  id: string;
  tenantId: string;
  code: string;
  productName: string;
  quantity: number;
  dueDate: string;
  status: OrderStatus;
  version: number;
  source: OrderSource;
  externalRef: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderEventRecord {
  id: string;
  tenantId: string;
  orderId: string;
  type: 'CREATED' | 'STATUS_CHANGED';
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorId: string;
  actorType: 'USER' | 'AGENT';
  at: Date;
}
