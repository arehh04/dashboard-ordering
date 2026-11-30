import type { AgentTool } from '@dashboard/contracts';

export interface Proposal {
  id: string;
  tenantId: string;
  actorId: string;
  action: AgentTool;
  payload: unknown;
  summary: string;
  resourceId: string | null;
  resourceVersion: number | null;
  expiresAt: Date;
  consumedAt: Date | null;
}

export type NewProposal = Omit<Proposal, 'id' | 'consumedAt'>;

export abstract class ProposalRepository {
  abstract create(input: NewProposal): Promise<Proposal>;
  abstract find(tenantId: string, id: string): Promise<Proposal | null>;
  /**
   * Atomic single-use claim: succeeds for exactly one caller, and only for the proposing actor,
   * inside the tenant, before expiry. Returns null otherwise.
   */
  abstract claim(tenantId: string, id: string, actorId: string, now: Date): Promise<Proposal | null>;
}
