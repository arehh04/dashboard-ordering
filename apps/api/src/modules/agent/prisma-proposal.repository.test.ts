import { createTestPrisma } from '../../../test/support/test-db';
import { PrismaProposalRepository } from './prisma-proposal.repository';

const future = () => new Date(Date.now() + 60_000);
const base = { tenantId: 'A', actorId: 'u1', action: 'create_order' as const, payload: { a: 1 }, summary: 's', resourceId: null, resourceVersion: null };

describe('PrismaProposalRepository', () => {
  it('round-trips the payload', async () => {
    const prisma = await createTestPrisma();
    const repo = new PrismaProposalRepository(prisma);
    const p = await repo.create({ ...base, expiresAt: future() });
    expect((await repo.find('A', p.id))?.payload).toEqual({ a: 1 });
    await prisma.$disconnect();
  });

  it('lets exactly one of many concurrent claims win', async () => {
    const prisma = await createTestPrisma();
    const repo = new PrismaProposalRepository(prisma);
    const p = await repo.create({ ...base, expiresAt: future() });
    const results = await Promise.all(Array.from({ length: 10 }, () => repo.claim('A', p.id, 'u1', new Date())));
    expect(results.filter(Boolean)).toHaveLength(1);
    await prisma.$disconnect();
  });

  it.each([
    ['another actor', 'A', 'u2', 0],
    ['another tenant', 'B', 'u1', 0],
    ['after expiry', 'A', 'u1', 120_000],
  ])('refuses a claim by %s', async (_name, tenantId, actorId, shiftMs) => {
    const prisma = await createTestPrisma();
    const repo = new PrismaProposalRepository(prisma);
    const p = await repo.create({ ...base, expiresAt: future() });
    expect(await repo.claim(tenantId, p.id, actorId, new Date(Date.now() + shiftMs))).toBeNull();
    await prisma.$disconnect();
  });
});
