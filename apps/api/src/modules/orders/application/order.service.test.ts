import { InMemoryOrderRepository } from '../../../../test/support/in-memory-order.repository';
import { AppError } from '../../../common/errors';
import { RequestContext } from '../../../common/request-context';
import { OrderService } from './order.service';

const NOW = new Date('2030-06-10T09:00:00.000Z');
const clock = { now: () => NOW };
const ctx = (over: Partial<RequestContext> = {}): RequestContext => ({
  tenantId: 'tenant-a',
  userId: 'user-1',
  role: 'manager',
  actorType: 'USER',
  ...over,
});
const input = { productName: 'Steel bracket', quantity: 200, dueDate: '2030-06-20' };

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
  await expect(promise).rejects.toBeInstanceOf(AppError);
}

describe('OrderService', () => {
  let repo: InMemoryOrderRepository;
  let service: OrderService;
  beforeEach(() => {
    repo = new InMemoryOrderRepository();
    service = new OrderService(repo, clock);
  });

  describe('create', () => {
    it('creates a pending order with a code, a priority and a CREATED audit event', async () => {
      const order = await service.create(ctx(), input);
      expect(order).toMatchObject({ code: 'PO-000001', status: 'PENDING', version: 1, source: 'MANUAL', quantity: 200 });
      expect(order.priority.score).toBeGreaterThan(0);
      expect(await service.events(ctx(), order.id)).toHaveLength(1);
    });

    it('marks orders created by the agent with source AGENT and the AGENT actor type', async () => {
      const order = await service.create(ctx({ actorType: 'AGENT' }), input);
      expect(order.source).toBe('AGENT');
      expect((await service.events(ctx(), order.id))[0]?.actorType).toBe('AGENT');
    });

    it('rejects a due date in the past', async () => {
      await expectCode(service.create(ctx(), { ...input, dueDate: '2030-06-09' }), 'VALIDATION_ERROR');
    });

    it('accepts a due date of today', async () => {
      await expect(service.create(ctx(), { ...input, dueDate: '2030-06-10' })).resolves.toBeDefined();
    });

    it('forbids viewers', async () => {
      await expectCode(service.create(ctx({ role: 'viewer' }), input), 'FORBIDDEN');
    });
  });

  describe('changeStatus', () => {
    it('applies a valid transition, bumps the version and records an event', async () => {
      const { id } = await service.create(ctx(), input);
      const updated = await service.changeStatus(ctx(), id, 'IN_PROGRESS', 1);
      expect(updated).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
      const events = await service.events(ctx(), id);
      expect(events.map((e) => e.type)).toEqual(['CREATED', 'STATUS_CHANGED']);
    });

    it('rejects an illegal transition with INVALID_TRANSITION', async () => {
      const { id } = await service.create(ctx(), input);
      await expectCode(service.changeStatus(ctx(), id, 'COMPLETED', 1), 'INVALID_TRANSITION');
    });

    it('rejects a stale version with VERSION_CONFLICT', async () => {
      const { id } = await service.create(ctx(), input);
      await service.changeStatus(ctx(), id, 'IN_PROGRESS', 1);
      await expectCode(service.changeStatus(ctx(), id, 'PENDING', 1), 'VERSION_CONFLICT');
    });

    it('returns NOT_FOUND for an unknown order', async () => {
      await expectCode(service.changeStatus(ctx(), 'missing', 'IN_PROGRESS', 1), 'NOT_FOUND');
    });

    it('treats another tenant\'s order as NOT_FOUND', async () => {
      const { id } = await service.create(ctx(), input);
      await expectCode(service.changeStatus(ctx({ tenantId: 'tenant-b' }), id, 'IN_PROGRESS', 1), 'NOT_FOUND');
    });

    it('forbids viewers', async () => {
      const { id } = await service.create(ctx(), input);
      await expectCode(service.changeStatus(ctx({ role: 'viewer' }), id, 'IN_PROGRESS', 1), 'FORBIDDEN');
    });
  });

  describe('list', () => {
    it('returns only the caller\'s tenant', async () => {
      await service.create(ctx(), input);
      await service.create(ctx({ tenantId: 'tenant-b' }), input);
      const page = await service.list(ctx(), { page: 1, pageSize: 20, sort: '-createdAt' });
      expect(page.total).toBe(1);
    });

    it('allows viewers to read', async () => {
      await service.create(ctx(), input);
      const page = await service.list(ctx({ role: 'viewer' }), { page: 1, pageSize: 20, sort: '-createdAt' });
      expect(page.data).toHaveLength(1);
    });

    it('paginates', async () => {
      for (let i = 0; i < 5; i++) await service.create(ctx(), input);
      const page = await service.list(ctx(), { page: 2, pageSize: 2, sort: 'createdAt' });
      expect(page).toMatchObject({ page: 2, pageSize: 2, total: 5 });
      expect(page.data.map((o) => o.code)).toEqual(['PO-000003', 'PO-000004']);
    });

    it('sorts by priority, highest first', async () => {
      await service.create(ctx(), { ...input, quantity: 5, dueDate: '2030-08-01' });
      await service.create(ctx(), { ...input, quantity: 900, dueDate: '2030-06-11' });
      const page = await service.list(ctx(), { page: 1, pageSize: 20, sort: 'priority' });
      expect(page.data.map((o) => o.code)).toEqual(['PO-000002', 'PO-000001']);
    });
  });

  describe('summary', () => {
    it('reports progress and due buckets from the clock date, leaving cancelled orders out of the total', async () => {
      const a = await service.create(ctx(), { ...input, dueDate: '2030-06-10' }); // due today by the clock
      await service.create(ctx(), { ...input, dueDate: '2030-06-12' }); // within 2 days
      const c = await service.create(ctx(), input);
      await service.changeStatus(ctx(), c.id, 'CANCELLED', 1);
      await service.create(ctx({ tenantId: 'tenant-b' }), input);

      const s = await service.summary(ctx({ role: 'viewer' }));
      expect(s.total).toBe(2);
      expect(s.byStatus).toMatchObject({ PENDING: 2, CANCELLED: 1 });
      expect(s.due).toEqual({ overdue: 0, today: 1, soon: 1, onTrack: 0 });
      expect(a.code).toBe('PO-000001');
    });
  });
});
