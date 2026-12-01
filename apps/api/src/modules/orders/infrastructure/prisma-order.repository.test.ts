import { describeOrderRepositoryContract } from '../../../../test/support/order-repository.contract';
import { createTestPrisma, isPostgresTest } from '../../../../test/support/test-db';
import { PrismaOrderRepository } from './prisma-order.repository';

// SQLite by default; PostgreSQL when TEST_POSTGRES_URL is set (`pnpm test:postgres`). Same contract either way.
describeOrderRepositoryContract(`Prisma / ${isPostgresTest ? 'PostgreSQL' : 'SQLite'}`, async () => {
  const prisma = await createTestPrisma();
  return { repo: new PrismaOrderRepository(prisma, { caseInsensitiveSearch: isPostgresTest }), close: () => prisma.$disconnect() };
});
