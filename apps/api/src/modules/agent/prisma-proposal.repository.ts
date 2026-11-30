import { PrismaClient, AgentProposal } from '@prisma/client';
import type { AgentTool } from '@dashboard/contracts';
import { NewProposal, Proposal, ProposalRepository } from './proposal.repository';

const toProposal = (r: AgentProposal): Proposal => ({
  id: r.id,
  tenantId: r.tenantId,
  actorId: r.actorId,
  action: r.action as AgentTool,
  payload: JSON.parse(r.payload),
  summary: r.summary,
  resourceId: r.resourceId,
  resourceVersion: r.resourceVersion,
  expiresAt: r.expiresAt,
  consumedAt: r.consumedAt,
});

export class PrismaProposalRepository extends ProposalRepository {
  constructor(private readonly prisma: PrismaClient) {
    super();
  }

  async create(input: NewProposal): Promise<Proposal> {
    return toProposal(await this.prisma.agentProposal.create({ data: { ...input, payload: JSON.stringify(input.payload) } }));
  }

  async find(tenantId: string, id: string): Promise<Proposal | null> {
    const row = await this.prisma.agentProposal.findFirst({ where: { id, tenantId } });
    return row ? toProposal(row) : null;
  }

  async claim(tenantId: string, id: string, actorId: string, now: Date): Promise<Proposal | null> {
    // One conditional UPDATE: the WHERE clause is what makes this single-use under concurrency.
    const { count } = await this.prisma.agentProposal.updateMany({
      where: { id, tenantId, actorId, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    return count === 1 ? this.find(tenantId, id) : null;
  }
}
