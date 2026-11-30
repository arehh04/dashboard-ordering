import {
  AGENT_TOOLS,
  AgentTool,
  createOrderToolSchema,
  OrderDto,
  ProposalDto,
  updateOrderStatusToolSchema,
} from '@dashboard/contracts';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { authorize } from '../../common/permissions';
import { RequestContext } from '../../common/request-context';
import { parse } from '../../common/zod';
import { assertTransition, InvalidTransitionError } from '../orders/domain/order-state-machine';
import { OrderService } from '../orders/application/order.service';
import { ModelProvider } from './model.provider';
import { Proposal, ProposalRepository } from './proposal.repository';

const STALE = (why: string) => new AppError('STALE_PROPOSAL', `${why} Please ask again.`);

/**
 * Agent actions are two-step: propose (nothing is written) then confirm.
 * The agent never touches the database; it only calls OrderService with the caller's own identity.
 */
export class AgentService {
  constructor(
    private readonly orders: OrderService,
    private readonly proposals: ProposalRepository,
    private readonly model: ModelProvider,
    private readonly clock: Clock,
    private readonly ttlMs: number,
  ) {}

  async propose(ctx: RequestContext, text: string): Promise<ProposalDto> {
    authorize(ctx, 'agent:propose');
    const now = this.clock.now();
    const call = await this.model.interpret(text, now); // untrusted output from here on

    if (!AGENT_TOOLS.includes(call.tool as AgentTool)) {
      throw new AppError('VALIDATION_ERROR', 'The assistant asked for an action that is not supported');
    }
    const tool = call.tool as AgentTool;

    let payload: unknown;
    let summary: string;
    let resourceId: string | null = null;
    let resourceVersion: number | null = null;

    if (tool === 'create_order') {
      const args = parse(createOrderToolSchema, call.args);
      payload = args;
      summary = `Create order: ${args.quantity} × ${args.productName}, due ${args.dueDate}`;
    } else {
      const args = parse(updateOrderStatusToolSchema, call.args);
      const { data } = await this.orders.list(ctx, { q: args.orderCode, page: 1, pageSize: 20, sort: '-createdAt' });
      const order = data.find((o) => o.code === args.orderCode);
      if (!order) throw new AppError('NOT_FOUND', `Order ${args.orderCode} not found`);
      try {
        assertTransition(order.status, args.status);
      } catch (e) {
        if (e instanceof InvalidTransitionError) throw new AppError('INVALID_TRANSITION', e.message);
        throw e;
      }
      payload = args;
      resourceId = order.id;
      resourceVersion = order.version;
      summary = `Change ${order.code} from ${order.status} to ${args.status}`;
    }

    const saved = await this.proposals.create({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: tool,
      payload,
      summary,
      resourceId,
      resourceVersion,
      expiresAt: new Date(now.getTime() + this.ttlMs),
    });
    return { id: saved.id, action: saved.action, summary: saved.summary, payload: saved.payload, expiresAt: saved.expiresAt.toISOString() };
  }

  async confirm(ctx: RequestContext, proposalId: string): Promise<{ order: OrderDto }> {
    authorize(ctx, 'agent:confirm'); // re-checked now, against the current caller

    const found = await this.proposals.find(ctx.tenantId, proposalId);
    // Wrong tenant, wrong actor and unknown id are indistinguishable on purpose.
    if (!found || found.actorId !== ctx.userId) throw new AppError('NOT_FOUND', 'Proposal not found');

    const now = this.clock.now();
    if (found.consumedAt || found.expiresAt <= now) throw STALE('This proposal has expired or was already used.');

    const agentCtx: RequestContext = { ...ctx, actorType: 'AGENT' };
    const preflight = await this.stalenessCheck(ctx, found);
    if (preflight) throw preflight;

    const claimed = await this.proposals.claim(ctx.tenantId, proposalId, ctx.userId, now);
    if (!claimed) throw STALE('This proposal has expired or was already used.');

    return { order: await this.execute(agentCtx, claimed) };
  }

  private async stalenessCheck(ctx: RequestContext, p: Proposal): Promise<AppError | null> {
    if (p.action !== 'update_order_status' || !p.resourceId) return null;
    try {
      const current = await this.orders.get(ctx, p.resourceId);
      return current.version === p.resourceVersion ? null : STALE('The order changed after this was proposed.');
    } catch (e) {
      if (e instanceof AppError && e.code === 'NOT_FOUND') return STALE('The order no longer exists.');
      throw e;
    }
  }

  private async execute(ctx: RequestContext, p: Proposal): Promise<OrderDto> {
    if (p.action === 'create_order') {
      return this.orders.create(ctx, parse(createOrderToolSchema, p.payload)); // validated again, never trusted from storage
    }
    const args = parse(updateOrderStatusToolSchema, p.payload);
    try {
      // Compare-and-set on the proposed version closes the gap between the check above and this write.
      return await this.orders.changeStatus(ctx, p.resourceId!, args.status, p.resourceVersion!);
    } catch (e) {
      if (e instanceof AppError && (e.code === 'VERSION_CONFLICT' || e.code === 'INVALID_TRANSITION')) {
        throw STALE('The order changed after this was proposed.');
      }
      throw e;
    }
  }
}
