import { PrismaClient } from '@prisma/client';
import { UserRecord, UserRepository } from './user.repository';

export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaClient) {
    super();
  }
  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }
}
