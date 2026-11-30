import { NewOrder, OrderRepository } from '../../src/modules/orders/application/ports/order.repository';

const actor = { id: 'user-1', type: 'USER' as const };
const base = { productName: 'Steel bracket', quantity: 10, dueDate: '2030-06-20', source: 'MANUAL' as const };
const page = { sort: 'createdAt' as const, skip: 0, take: 50 };

/** Behaviour every OrderRepository implementation must satisfy. */
export function describeOrderRepositoryContract(name: string, make: () => Promise<{ repo: OrderRepository; close?: () => Promise<void> }>) {
  describe(`OrderRepository contract: ${name}`, () => {
    let repo: OrderRepository;
    let close: (() => Promise<void>) | undefined;
    beforeEach(async () => ({ repo, close } = await make()));
    afterEach(async () => close?.());

    it('allocates sequential codes per tenant', async () => {
      const a1 = await repo.create('A', base, actor);
      const a2 = await repo.create('A', base, actor);
      const b1 = await repo.create('B', base, actor);
      expect([a1.code, a2.code, b1.code]).toEqual(['PO-000001', 'PO-000002', 'PO-000001']);
    });

    it('creates orders as PENDING at version 1 with a CREATED event', async () => {
      const o = await repo.create('A', base, actor);
      expect(o).toMatchObject({ status: 'PENDING', version: 1, tenantId: 'A', createdById: 'user-1' });
      const events = await repo.listEvents('A', o.id);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ type: 'CREATED', fromStatus: null, toStatus: 'PENDING', actorId: 'user-1', actorType: 'USER' });
    });

    it('generates unique codes under concurrent creation', async () => {
      const created = await Promise.all(Array.from({ length: 20 }, () => repo.create('A', base, actor)));
      expect(new Set(created.map((o) => o.code)).size).toBe(20);
    });

    it('does not return another tenant\'s order', async () => {
      const o = await repo.create('A', base, actor);
      expect(await repo.findById('B', o.id)).toBeNull();
      expect((await repo.list('B', page)).total).toBe(0);
      expect(await repo.listEvents('B', o.id)).toEqual([]);
    });

    it('filters by status and text, and paginates with a total', async () => {
      await repo.create('A', { ...base, productName: 'Widget' }, actor);
      const gear = await repo.create('A', { ...base, productName: 'Gear' }, actor);
      await repo.create('A', { ...base, productName: 'Gearbox' }, actor);
      await repo.updateStatus('A', gear.id, 1, 'IN_PROGRESS', actor);

      expect((await repo.list('A', { ...page, status: 'IN_PROGRESS' })).items.map((o) => o.productName)).toEqual(['Gear']);
      expect((await repo.list('A', { ...page, q: 'gear' })).total).toBe(2);
      const second = await repo.list('A', { ...page, skip: 2, take: 2 });
      expect(second).toMatchObject({ total: 3 });
      expect(second.items).toHaveLength(1);
    });

    it('updates status, bumps the version and appends an event', async () => {
      const o = await repo.create('A', base, actor);
      const updated = await repo.updateStatus('A', o.id, 1, 'IN_PROGRESS', { id: 'agent-user', type: 'AGENT' });
      expect(updated).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
      const events = await repo.listEvents('A', o.id);
      expect(events[1]).toMatchObject({ type: 'STATUS_CHANGED', fromStatus: 'PENDING', toStatus: 'IN_PROGRESS', actorType: 'AGENT' });
    });

    it('returns null and changes nothing when the version is stale', async () => {
      const o = await repo.create('A', base, actor);
      expect(await repo.updateStatus('A', o.id, 99, 'IN_PROGRESS', actor)).toBeNull();
      expect((await repo.findById('A', o.id))?.status).toBe('PENDING');
      expect(await repo.listEvents('A', o.id)).toHaveLength(1);
    });

    it('returns null when updating another tenant\'s order', async () => {
      const o = await repo.create('A', base, actor);
      expect(await repo.updateStatus('B', o.id, 1, 'IN_PROGRESS', actor)).toBeNull();
    });

    it('summarises one tenant by status, source and due bucket, using the database not a page of rows', async () => {
      const mk = (over: Partial<NewOrder> = {}) => repo.create('A', { ...base, ...over }, actor);
      await mk({ dueDate: '2030-06-08' }); // open, overdue
      await mk({ dueDate: '2030-06-10' }); // open, due today
      const soon = await mk({ dueDate: '2030-06-12', source: 'AGENT' }); // open, due within the soon window
      await mk({ dueDate: '2030-06-30' }); // open, on track
      const done = await mk({ dueDate: '2030-06-01' }); // finished orders are never late
      const cancelled = await mk({ dueDate: '2030-06-01' });
      await repo.updateStatus('A', soon.id, 1, 'IN_PROGRESS', actor);
      await repo.updateStatus('A', done.id, 1, 'IN_PROGRESS', actor);
      await repo.updateStatus('A', done.id, 2, 'COMPLETED', actor);
      await repo.updateStatus('A', cancelled.id, 1, 'CANCELLED', actor);
      await repo.create('B', base, actor); // another tenant never leaks in

      expect(await repo.summarize('A', { today: '2030-06-10', soonUntil: '2030-06-12' })).toEqual({
        byStatus: { PENDING: 3, IN_PROGRESS: 1, COMPLETED: 1, CANCELLED: 1 },
        bySource: { MANUAL: 5, AGENT: 1, LEGACY_SYNC: 0 },
        due: { overdue: 1, today: 1, soon: 1, onTrack: 1 },
      });
    });

    it('lets exactly one of two concurrent updates with the same version win', async () => {
      const o = await repo.create('A', base, actor);
      const results = await Promise.all([
        repo.updateStatus('A', o.id, 1, 'IN_PROGRESS', actor),
        repo.updateStatus('A', o.id, 1, 'CANCELLED', actor),
      ]);
      expect(results.filter((r) => r !== null)).toHaveLength(1);
      expect(await repo.listEvents('A', o.id)).toHaveLength(2);
      expect((await repo.findById('A', o.id))?.version).toBe(2);
    });
  });
}
