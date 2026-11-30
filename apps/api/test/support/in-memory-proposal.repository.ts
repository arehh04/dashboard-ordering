import { randomUUID } from 'crypto';
import { NewProposal, Proposal, ProposalRepository } from '../../src/modules/agent/proposal.repository';

export class InMemoryProposalRepository extends ProposalRepository {
  rows: Proposal[] = [];

  async create(input: NewProposal): Promise<Proposal> {
    const row: Proposal = { ...input, id: randomUUID(), consumedAt: null };
    this.rows.push(row);
    return { ...row };
  }

  async find(tenantId: string, id: string): Promise<Proposal | null> {
    const row = this.rows.find((r) => r.tenantId === tenantId && r.id === id);
    return row ? { ...row } : null;
  }

  /** Synchronous check-and-set: the in-memory equivalent of a conditional UPDATE. */
  async claim(tenantId: string, id: string, actorId: string, now: Date): Promise<Proposal | null> {
    const row = this.rows.find((r) => r.tenantId === tenantId && r.id === id && r.actorId === actorId && r.consumedAt === null && r.expiresAt > now);
    if (!row) return null;
    row.consumedAt = now;
    return { ...row };
  }
}
