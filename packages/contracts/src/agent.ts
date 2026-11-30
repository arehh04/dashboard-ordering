import { z } from 'zod';
import { createOrderSchema, orderStatusSchema } from './order';

export const proposeSchema = z.object({ text: z.string().trim().min(1).max(500) });
export const confirmSchema = z.object({ proposalId: z.string().min(1).max(100) });

/** Tool schemas: the only actions an agent may propose. Shared so the agent can later move to another runtime. */
export const createOrderToolSchema = createOrderSchema;
export const updateOrderStatusToolSchema = z.object({
  orderCode: z.string().trim().regex(/^PO-\d{6}$/, 'must look like PO-000123'),
  status: orderStatusSchema,
});

export const AGENT_TOOLS = ['create_order', 'update_order_status'] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

export interface ProposalDto {
  id: string;
  action: AgentTool;
  summary: string;
  payload: unknown;
  expiresAt: string;
}
