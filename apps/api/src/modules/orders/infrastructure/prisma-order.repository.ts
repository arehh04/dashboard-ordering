import { PrismaClient, Prisma, Order as PrismaOrder, OrderEvent as PrismaEvent } from '@prisma/client';
import type { OrderStatus } from '@dashboard/contracts';
import { Order, OrderEventRecord } from '../domain/order.entity';
import { Actor, ListParams, NewOrder, OrderRepository } from '../application/ports/order.repository';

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

export class PrismaOrderRepository extends OrderRepository {
  constructor(private readonly prisma: PrismaClient) {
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
    const where: Prisma.OrderWhereInput = {
      tenantId,
      ...(p.status ? { status: p.status } : {}),
      ...(p.q ? { OR: [{ productName: { contains: p.q } }, { code: { contains: p.q } }] } : {}),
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
}
