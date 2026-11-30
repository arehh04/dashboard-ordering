import { InMemoryOrderRepository } from '../../../test/support/in-memory-order.repository';
import { InMemoryProposalRepository } from '../../../test/support/in-memory-proposal.repository';
import { RequestContext } from '../../common/request-context';
import { OrderService } from '../orders/application/order.service';
import { AgentService } from './agent.service';
import { ModelProvider, ToolCall } from './model.provider';
import { MockModelProvider } from './mock-model.provider';

let now = new Date('2030-06-12T10:00:00.000Z');
const clock = { now: () => now };
const TTL = 5 * 60_000;
const ctx = (over: Partial<RequestContext> = {}): RequestContext => ({ tenantId: 'A', userId: 'mgr-1', role: 'manager', actorType: 'USER', ...over });

class ScriptedModel extends ModelProvider {
  constructor(private call: ToolCall) {
    super();
  }
  async interpret() {
    return this.call;
  }
}

function setup(model: ModelProvider = new MockModelProvider()) {
  const orderRepo = new InMemoryOrderRepository();
  const orders = new OrderService(orderRepo, clock);
  const proposals = new InMemoryProposalRepository();
  return { orderRepo, orders, proposals, agent: new AgentService(orders, proposals, model, clock, TTL) };
}

const CREATE = 'Create an order for 200 steel brackets due 2030-06-20';

describe('AgentService', () => {
  beforeEach(() => {
    now = new Date('2030-06-12T10:00:00.000Z');
  });

  describe('propose', () => {
    it('stores a proposal and writes no order', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      expect(p).toMatchObject({ action: 'create_order', summary: 'Create order: 200 × steel brackets, due 2030-06-20' });
      expect(p.expiresAt).toBe(new Date(now.getTime() + TTL).toISOString());
      expect(orderRepo.orders).toHaveLength(0);
    });

    it('forbids viewers', async () => {
      await expect(setup().agent.propose(ctx({ role: 'viewer' }), CREATE)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('rejects an unknown tool from the model and stores nothing', async () => {
      const { agent, proposals } = setup(new ScriptedModel({ tool: 'delete_everything', args: {} }));
      await expect(agent.propose(ctx(), 'x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(proposals.rows).toHaveLength(0);
    });

    it('rejects model arguments that fail the tool schema', async () => {
      const { agent, proposals } = setup(new ScriptedModel({ tool: 'create_order', args: { productName: 'x', quantity: -5, dueDate: '2030-06-20' } }));
      await expect(agent.propose(ctx(), 'x')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(proposals.rows).toHaveLength(0);
    });

    it('rejects a status change for an unknown order code', async () => {
      await expect(setup().agent.propose(ctx(), 'start PO-000099')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('rejects an illegal transition up front', async () => {
      const { agent, orders } = setup();
      await orders.create(ctx(), { productName: 'x', quantity: 1, dueDate: '2030-06-20' });
      await expect(agent.propose(ctx(), 'complete PO-000001')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    });

    it('will not see another tenant\'s order by code', async () => {
      const { agent, orders } = setup();
      await orders.create(ctx({ tenantId: 'B' }), { productName: 'x', quantity: 1, dueDate: '2030-06-20' });
      await expect(agent.propose(ctx(), 'start PO-000001')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('confirm: create', () => {
    it('creates the order through the normal service, attributed to the agent', async () => {
      const { agent, orders } = setup();
      const p = await agent.propose(ctx(), CREATE);
      const { order } = await agent.confirm(ctx(), p.id);
      expect(order).toMatchObject({ productName: 'steel brackets', quantity: 200, source: 'AGENT', status: 'PENDING' });
      const events = await orders.events(ctx(), order.id);
      expect(events[0]).toMatchObject({ actorType: 'AGENT', actorId: 'mgr-1' });
    });

    it('is single-use: a replay creates nothing more', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      await agent.confirm(ctx(), p.id);
      await expect(agent.confirm(ctx(), p.id)).rejects.toMatchObject({ code: 'STALE_PROPOSAL' });
      expect(orderRepo.orders).toHaveLength(1);
    });

    it('lets exactly one of two concurrent confirms execute', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      const results = await Promise.allSettled([agent.confirm(ctx(), p.id), agent.confirm(ctx(), p.id)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(orderRepo.orders).toHaveLength(1);
    });

    it('refuses an expired proposal', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      now = new Date(now.getTime() + TTL + 1);
      await expect(agent.confirm(ctx(), p.id)).rejects.toMatchObject({ code: 'STALE_PROPOSAL' });
      expect(orderRepo.orders).toHaveLength(0);
    });
  });

  describe('confirm: authorisation and binding', () => {
    it('does not treat the proposal id alone as authorisation: another user gets NOT_FOUND', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      await expect(agent.confirm(ctx({ userId: 'mgr-2' }), p.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(orderRepo.orders).toHaveLength(0);
    });

    it('does not let another tenant confirm', async () => {
      const { agent } = setup();
      const p = await agent.propose(ctx(), CREATE);
      await expect(agent.confirm(ctx({ tenantId: 'B' }), p.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('re-checks authorisation at confirm time', async () => {
      const { agent, orderRepo } = setup();
      const p = await agent.propose(ctx(), CREATE);
      await expect(agent.confirm(ctx({ role: 'viewer' }), p.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(orderRepo.orders).toHaveLength(0);
    });

    it('returns NOT_FOUND for an unknown proposal id', async () => {
      await expect(setup().agent.confirm(ctx(), 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('confirm: update status', () => {
    async function proposeStart() {
      const s = setup();
      const created = await s.orders.create(ctx(), { productName: 'x', quantity: 1, dueDate: '2030-06-20' });
      const p = await s.agent.propose(ctx(), 'start PO-000001');
      return { ...s, created, p };
    }

    it('applies the change when the order is still at the proposed version', async () => {
      const { agent, orders, created, p } = await proposeStart();
      const { order } = await agent.confirm(ctx(), p.id);
      expect(order).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
      expect((await orders.events(ctx(), created.id)).at(-1)).toMatchObject({ actorType: 'AGENT' });
    });

    it('refuses a stale proposal when someone else changed the order meanwhile', async () => {
      const { agent, orders, created, p } = await proposeStart();
      await orders.changeStatus(ctx({ userId: 'mgr-2' }), created.id, 'CANCELLED', 1);
      await expect(agent.confirm(ctx(), p.id)).rejects.toMatchObject({ code: 'STALE_PROPOSAL' });
      expect((await orders.get(ctx(), created.id)).status).toBe('CANCELLED');
    });
  });
});
