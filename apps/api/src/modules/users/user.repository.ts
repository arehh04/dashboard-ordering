import type { Role } from '../../common/request-context';

export interface UserRecord {
  id: string;
  tenantId: string;
  email: string;
  passwordHash: string;
  role: Role;
}

export abstract class UserRepository {
  abstract findByEmail(email: string): Promise<UserRecord | null>;
}
