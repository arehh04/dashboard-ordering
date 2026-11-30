import type { FastifyRequest } from 'fastify';

export type Role = 'manager' | 'viewer';
export type ActorType = 'USER' | 'AGENT';

/** Who is calling and for which tenant. Always derived from the verified token, never from request bodies. */
export interface RequestContext {
  tenantId: string;
  userId: string;
  role: Role;
  actorType: ActorType;
}

/** A request after the auth guard has attached the verified caller. */
export type AuthedRequest = FastifyRequest & { ctx?: RequestContext };
