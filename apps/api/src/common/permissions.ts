import { AppError } from './errors';
import { RequestContext, Role } from './request-context';

export type Permission = 'orders:read' | 'orders:create' | 'orders:update' | 'agent:propose' | 'agent:confirm';

const MATRIX: Record<Role, readonly Permission[]> = {
  viewer: ['orders:read'],
  manager: ['orders:read', 'orders:create', 'orders:update', 'agent:propose', 'agent:confirm'],
};

export function authorize(ctx: RequestContext, permission: Permission): void {
  if (!MATRIX[ctx.role]?.includes(permission)) {
    throw new AppError('FORBIDDEN', 'You do not have permission to perform this action');
  }
}
