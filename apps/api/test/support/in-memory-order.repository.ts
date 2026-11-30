import { randomUUID } from 'crypto';
import type { OrderStatus } from '@dashboard/contracts';
import { Order, OrderEventRecord } from '../../src/modules/orders/domain/order.entity';
import {
  Actor,
  ListParams,
  NewOrder,
  OrderRepository,
  SummaryCounts,
  SummaryWindow,
} from '../../src/modules/orders/application/ports/order.repository';

/** Test double with the same observable semantics as the Prisma repository. */
export class InMemoryOrderRepository extends OrderRepository {
  orders: Order[] = [];
  events: OrderEventRecord[] = [];
  private counters = new Map<string, number>();

  async create(tenantId: string, input: NewOrder, actor: Actor): Promise<Order> {
    const n = this.counters.get(tenantId) ?? 1;
    this.counters.set(tenantId, n + 1);
    const now = new Date();
    const order: Order = {
      id: randomUUID(),
      tenantId,
      code: `PO-${String(n).padStart(6, '0')}`,
      ...input,
      status: 'PENDING',
      version: 1,
      externalRef: null,
      createdById: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    this.orders.push(order);
    this.events.push({ id: randomUUID(), tenantId, orderId: order.id, type: 'CREATED', fromStatus: null, toStatus: 'PENDING', actorId: actor.id, actorType: actor.type, at: now });
    return { ...order };
  }

  async findById(tenantId: string, id: string): Promise<Order | null> {
    const found = this.orders.find((o) => o.tenantId === tenantId && o.id === id);
    return found ? { ...found } : null;
  }

  async list(tenantId: string, p: ListParams): Promise<{ items: Order[]; total: number }> {
    let rows = this.orders.filter((o) => o.tenantId === tenantId);
    if (p.status) rows = rows.filter((o) => o.status === p.status);
    if (p.q) rows = rows.filter((o) => o.productName.toLowerCase().includes(p.q!.toLowerCase()) || o.code.toLowerCase().includes(p.q!.toLowerCase()));
    const key = p.sort.replace('-', '') as 'dueDate' | 'createdAt';
    const dir = p.sort.startsWith('-') ? -1 : 1;
    rows = [...rows].sort((a, b) => (String(a[key]) < String(b[key]) ? -dir : String(a[key]) > String(b[key]) ? dir : 0));
    return { items: rows.slice(p.skip, p.skip + p.take).map((o) => ({ ...o })), total: rows.length };
  }

  async updateStatus(tenantId: string, id: string, expectedVersion: number, to: OrderStatus, actor: Actor): Promise<Order | null> {
    const order = this.orders.find((o) => o.tenantId === tenantId && o.id === id && o.version === expectedVersion);
    if (!order) return null;
    const from = order.status;
    order.status = to;
    order.version += 1;
    order.updatedAt = new Date();
    this.events.push({ id: randomUUID(), tenantId, orderId: id, type: 'STATUS_CHANGED', fromStatus: from, toStatus: to, actorId: actor.id, actorType: actor.type, at: order.updatedAt });
    return { ...order };
  }

  async listEvents(tenantId: string, orderId: string): Promise<OrderEventRecord[]> {
    return this.events.filter((e) => e.tenantId === tenantId && e.orderId === orderId);
  }

  async summarize(tenantId: string, w: SummaryWindow): Promise<SummaryCounts> {
    const rows = this.orders.filter((o) => o.tenantId === tenantId);
    const open = rows.filter((o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS');
    const count = <K extends string>(keys: readonly K[], pick: (o: Order) => string) =>
      Object.fromEntries(keys.map((k) => [k, rows.filter((o) => pick(o) === k).length])) as Record<K, number>;
    return {
      byStatus: count(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const, (o) => o.status),
      bySource: count(['MANUAL', 'AGENT', 'LEGACY_SYNC'] as const, (o) => o.source),
      due: {
        overdue: open.filter((o) => o.dueDate < w.today).length,
        today: open.filter((o) => o.dueDate === w.today).length,
        soon: open.filter((o) => o.dueDate > w.today && o.dueDate <= w.soonUntil).length,
        onTrack: open.filter((o) => o.dueDate > w.soonUntil).length,
      },
    };
  }
}
