import { hash } from '@node-rs/argon2';
import { PrismaClient } from '@prisma/client';
import { PrismaOrderRepository } from '../src/modules/orders/infrastructure/prisma-order.repository';

/** Demo data. Passwords are for local/demo use only. Idempotent: does nothing if already seeded. */
export const DEMO_PASSWORD = 'Passw0rd!demo';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function main() {
  const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  if (await prisma.tenant.findFirst()) {
    console.log('Seed skipped: data already present.');
    return prisma.$disconnect();
  }

  const passwordHash = await hash(DEMO_PASSWORD);
  await prisma.tenant.createMany({ data: [{ id: 'tenant-acme', name: 'Acme Manufacturing' }, { id: 'tenant-borealis', name: 'Borealis Parts' }] });
  await prisma.user.createMany({
    data: [
      { tenantId: 'tenant-acme', email: 'manager@acme.test', passwordHash, role: 'manager' },
      { tenantId: 'tenant-acme', email: 'viewer@acme.test', passwordHash, role: 'viewer' },
      { tenantId: 'tenant-borealis', email: 'manager@borealis.test', passwordHash, role: 'manager' },
    ],
  });

  const repo = new PrismaOrderRepository(prisma);
  const system = { id: 'seed', type: 'USER' as const };
  const acme: Array<[string, number, number, 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | null]> = [
    ['Steel bracket 40mm', 850, 2, 'IN_PROGRESS'],
    ['Aluminium housing', 120, 5, null],
    ['Hydraulic pump seal', 40, 12, null],
    ['Gearbox casing', 600, 1, null],
    ['Copper busbar', 300, 20, 'IN_PROGRESS'],
    ['Control panel PCB', 1000, 3, null],
    ['Fastener kit M8', 5000, 30, null],
    ['Bearing 6204', 220, -2, 'COMPLETED'],
    ['Motor shaft', 75, 9, 'CANCELLED'],
  ];
  for (const [productName, quantity, offset, target] of acme) {
    const o = await repo.create('tenant-acme', { productName, quantity, dueDate: day(offset), source: 'MANUAL' }, system);
    if (target === 'IN_PROGRESS') await repo.updateStatus('tenant-acme', o.id, 1, 'IN_PROGRESS', system);
    if (target === 'COMPLETED') {
      const wip = await repo.updateStatus('tenant-acme', o.id, 1, 'IN_PROGRESS', system);
      await repo.updateStatus('tenant-acme', o.id, wip!.version, 'COMPLETED', system);
    }
    if (target === 'CANCELLED') await repo.updateStatus('tenant-acme', o.id, 1, 'CANCELLED', system);
  }
  await repo.create('tenant-borealis', { productName: 'Valve body (other tenant)', quantity: 10, dueDate: day(7), source: 'MANUAL' }, system);

  console.log('Seeded 2 tenants, 3 users, 10 orders. Demo password:', DEMO_PASSWORD);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
