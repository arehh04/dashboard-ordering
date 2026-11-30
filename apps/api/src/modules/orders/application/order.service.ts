import type { ListOrdersQuery, CreateOrderInput, OrderDto, OrderEventDto, OrderPage, OrderStatus, OrderSummary } from '@dashboard/contracts';
import { Clock } from '../../../common/clock';
import { AppError } from '../../../common/errors';
import { authorize } from '../../../common/permissions';
import { RequestContext } from '../../../common/request-context';
import { Order, OrderEventRecord } from '../domain/order.entity';
import { assertTransition, InvalidTransitionError } from '../domain/order-state-machine';
import { computePriority } from '../domain/priority';
import { ListParams, OrderRepository } from './ports/order.repository';

/** Upper bound for in-memory priority sorting. Beyond this, priority must be materialised (see DESIGN.md 14). */
const PRIORITY_SORT_LIMIT = 5000;
/** Orders due within this many days (after today) count as "due soon". Matches the UI's amber threshold. */
const SOON_DAYS = 2;
const DAY_MS = 86_400_000;

export class OrderService {
  constructor(
    private readonly repo: OrderRepository,
    private readonly clock: Clock,
  ) {}

  async create(ctx: RequestContext, input: CreateOrderInput): Promise<OrderDto> {
    authorize(ctx, 'orders:create');
    const today = this.clock.now().toISOString().slice(0, 10);
    if (input.dueDate < today) {
      throw new AppError('VALIDATION_ERROR', 'Invalid order', [{ path: 'dueDate', message: 'must not be in the past' }]);
    }
    const order = await this.repo.create(
      ctx.tenantId,
      { ...input, source: ctx.actorType === 'AGENT' ? 'AGENT' : 'MANUAL' },
      { id: ctx.userId, type: ctx.actorType },
    );
    return this.toDto(order);
  }

  async list(ctx: RequestContext, query: ListOrdersQuery): Promise<OrderPage> {
    authorize(ctx, 'orders:read');
    const base = { status: query.status, q: query.q };

    if (query.sort === 'priority') {
      const { items, total } = await this.repo.list(ctx.tenantId, { ...base, sort: 'dueDate', skip: 0, take: PRIORITY_SORT_LIMIT });
      const sorted = items.map((o) => this.toDto(o)).sort((a, b) => b.priority.score - a.priority.score || a.dueDate.localeCompare(b.dueDate));
      const start = (query.page - 1) * query.pageSize;
      return { data: sorted.slice(start, start + query.pageSize), page: query.page, pageSize: query.pageSize, total };
    }

    const params: ListParams = { ...base, sort: query.sort, skip: (query.page - 1) * query.pageSize, take: query.pageSize };
    const { items, total } = await this.repo.list(ctx.tenantId, params);
    return { data: items.map((o) => this.toDto(o)), page: query.page, pageSize: query.pageSize, total };
  }

  async get(ctx: RequestContext, id: string): Promise<OrderDto> {
    authorize(ctx, 'orders:read');
    const order = await this.repo.findById(ctx.tenantId, id);
    if (!order) throw new AppError('NOT_FOUND', 'Order not found');
    return this.toDto(order);
  }

  async changeStatus(ctx: RequestContext, id: string, to: OrderStatus, expectedVersion: number): Promise<OrderDto> {
    authorize(ctx, 'orders:update');
    const current = await this.repo.findById(ctx.tenantId, id);
    if (!current) throw new AppError('NOT_FOUND', 'Order not found');

    try {
      assertTransition(current.status, to);
    } catch (e) {
      if (e instanceof InvalidTransitionError) throw new AppError('INVALID_TRANSITION', e.message);
      throw e;
    }

    const updated = await this.repo.updateStatus(ctx.tenantId, id, expectedVersion, to, { id: ctx.userId, type: ctx.actorType });
    if (!updated) throw new AppError('VERSION_CONFLICT', 'The order was changed by someone else. Reload and try again.');
    return this.toDto(updated);
  }

  /** Tenant-wide progress for the dashboard, independent of paging and filters. */
  async summary(ctx: RequestContext): Promise<OrderSummary> {
    authorize(ctx, 'orders:read');
    const now = this.clock.now();
    const today = now.toISOString().slice(0, 10);
    const soonUntil = new Date(now.getTime() + SOON_DAYS * DAY_MS).toISOString().slice(0, 10);
    const counts = await this.repo.summarize(ctx.tenantId, { today, soonUntil });
    const all = Object.values(counts.byStatus).reduce((a, b) => a + b, 0);
    return { total: all - counts.byStatus.CANCELLED, ...counts };
  }

  async events(ctx: RequestContext, id: string): Promise<OrderEventDto[]> {
    authorize(ctx, 'orders:read');
    if (!(await this.repo.findById(ctx.tenantId, id))) throw new AppError('NOT_FOUND', 'Order not found');
    return (await this.repo.listEvents(ctx.tenantId, id)).map(toEventDto);
  }

  private toDto(o: Order): OrderDto {
    return {
      id: o.id,
      code: o.code,
      productName: o.productName,
      quantity: o.quantity,
      dueDate: o.dueDate,
      status: o.status,
      version: o.version,
      source: o.source,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      priority: computePriority(o, this.clock.now()),
    };
  }
}

function toEventDto(e: OrderEventRecord): OrderEventDto {
  return { id: e.id, orderId: e.orderId, type: e.type, fromStatus: e.fromStatus, toStatus: e.toStatus, actorId: e.actorId, actorType: e.actorType, at: e.at.toISOString() };
}
