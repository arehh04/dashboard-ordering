import { PrismaClient, Prisma, Order as PrismaOrder, OrderEvent as PrismaEvent } from '@prisma/client';
import { ORDER_SOURCES, ORDER_STATUSES, type OrderStatus } from '@dashboard/contracts';
import { Order, OrderEventRecord } from '../domain/order.entity';
import { Actor, ListParams, NewOrder, OrderRepository, SummaryCounts, SummaryWindow } from '../application/ports/order.repository';

// SQLite serialises writers; give concurrent transactions time to queue instead of failing fast.
const TX = { maxWait: 15_000, timeout: 15_000 };

const SORTS: Record<ListParams['sort'], Prisma.OrderOrderByWithRelationInput> = {
  dueDate: { dueDate: 'asc' },
  '-dueDate': { dueDate: 'desc' },
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
};

const toOrder = (o: PrismaOrder): Order => ({ ...o });
const toEvent = (e: PrismaEvent): OrderEventRecord => ({ ...e });

export interface PrismaOrderRepositoryOptions {
  /**
   * Text search ignores case. SQLite's LIKE already does; PostgreSQL's does not, and SQLite rejects
   * Prisma's `mode: 'insensitive'`, so the caller says which database it is running on.
   */
  caseInsensitiveSearch?: boolean;
}

export class PrismaOrderRepository extends OrderRepository {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: PrismaOrderRepositoryOptions = {},
  ) {
    super();
  }

  create(tenantId: string, input: NewOrder, actor: Actor): Promise<Order> {
    return this.prisma.$transaction(async (tx) => {
      // Atomic per-tenant counter: concurrent creates can never be handed the same number.
      const counter = await tx.orderCounter.upsert({
        where: { tenantId },
        create: { tenantId, next: 2 },
        update: { next: { increment: 1 } },
      });
      const code = `PO-${String(counter.next - 1).padStart(6, '0')}`;
      const order = await tx.order.create({
        data: { tenantId, code, ...input, createdById: actor.id },
      });
      await tx.orderEvent.create({
        data: { tenantId, orderId: order.id, type: 'CREATED', toStatus: 'PENDING', actorId: actor.id, actorType: actor.type },
      });
      return toOrder(order);
    }, TX);
  }

  async findById(tenantId: string, id: string): Promise<Order | null> {
    const order = await this.prisma.order.findFirst({ where: { id, tenantId } });
    return order ? toOrder(order) : null;
  }

  async list(tenantId: string, p: ListParams): Promise<{ items: Order[]; total: number }> {
    const mode = this.options.caseInsensitiveSearch ? ({ mode: 'insensitive' } as const) : {};
    const where: Prisma.OrderWhereInput = {
      tenantId,
      ...(p.status ? { status: p.status } : {}),
      ...(p.q ? { OR: [{ productName: { contains: p.q, ...mode } }, { code: { contains: p.q, ...mode } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.order.findMany({ where, orderBy: [SORTS[p.sort], { id: 'asc' }], skip: p.skip, take: p.take }),
      this.prisma.order.count({ where }),
    ]);
    return { items: items.map(toOrder), total };
  }

  updateStatus(tenantId: string, id: string, expectedVersion: number, to: OrderStatus, actor: Actor): Promise<Order | null> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.order.findFirst({ where: { id, tenantId, version: expectedVersion }, select: { status: true } });
      // Compare-and-set: the WHERE clause on version is what makes this atomic.
      const result = await tx.order.updateMany({
        where: { id, tenantId, version: expectedVersion },
        data: { status: to, version: { increment: 1 } },
      });
      if (result.count === 0 || !current) return null;
      await tx.orderEvent.create({
        data: { tenantId, orderId: id, type: 'STATUS_CHANGED', fromStatus: current.status, toStatus: to, actorId: actor.id, actorType: actor.type },
      });
      const updated = await tx.order.findFirstOrThrow({ where: { id, tenantId } });
      return toOrder(updated);
    }, TX);
  }

  async listEvents(tenantId: string, orderId: string): Promise<OrderEventRecord[]> {
    const events = await this.prisma.orderEvent.findMany({ where: { tenantId, orderId }, orderBy: [{ at: 'asc' }, { id: 'asc' }] });
    return events.map(toEvent);
  }

  async summarize(tenantId: string, w: SummaryWindow): Promise<SummaryCounts> {
    const open: Prisma.OrderWhereInput = { tenantId, status: { in: ['PENDING', 'IN_PROGRESS'] } };
    // Six indexed COUNT/GROUP BY queries (tenantId+status, tenantId+dueDate). Cost does not grow with page size.
    const [statuses, sources, overdue, today, soon, onTrack] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ['source'], where: { tenantId }, _count: { _all: true } }),
      this.prisma.order.count({ where: { ...open, dueDate: { lt: w.today } } }),
      this.prisma.order.count({ where: { ...open, dueDate: w.today } }),
      this.prisma.order.count({ where: { ...open, dueDate: { gt: w.today, lte: w.soonUntil } } }),
      this.prisma.order.count({ where: { ...open, dueDate: { gt: w.soonUntil } } }),
    ]);
    const zeros = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
    const byStatus = zeros(ORDER_STATUSES);
    for (const row of statuses) byStatus[row.status] = row._count._all;
    const bySource = zeros(ORDER_SOURCES);
    for (const row of sources) bySource[row.source] = row._count._all;
    return { byStatus, bySource, due: { overdue, today, soon, onTrack } };
  }
}
