import { describeOrderRepositoryContract } from '../../../../test/support/order-repository.contract';
import { createTestPrisma } from '../../../../test/support/test-db';
import { PrismaOrderRepository } from './prisma-order.repository';

describeOrderRepositoryContract('Prisma / SQLite', async () => {
  const prisma = await createTestPrisma();
  return { repo: new PrismaOrderRepository(prisma), close: () => prisma.$disconnect() };
});
