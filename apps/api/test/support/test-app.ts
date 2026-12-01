import { Test } from '@nestjs/testing';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { hash } from '@node-rs/argon2';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { configureApp, createAdapter } from '../../src/bootstrap';
import { AppConfig } from '../../src/infrastructure/config';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { createTestPrisma, isPostgresTest, POSTGRES_URL } from './test-db';

export const PASSWORD = 'Passw0rd!test';

export const testConfig: AppConfig = {
  port: 0,
  nodeEnv: 'test',
  databaseUrl: 'unused',
  jwtSecret: 'e2e-secret-e2e-secret-e2e-secret-e2e',
  jwtExpiresIn: '15m',
  corsOrigins: ['http://allowed.test'],
  loginMaxFailures: 5,
  loginWindowMs: 15 * 60_000,
  loginIpLimit: 10,
  proposalTtlMs: 5 * 60_000,
};

export interface TestApp {
  app: NestFastifyApplication;
  prisma: PrismaClient;
  login(email: string): Promise<string>;
  close(): Promise<void>;
}

export async function createTestApp(over: Partial<AppConfig> = {}): Promise<TestApp> {
  const prisma = await createTestPrisma();
  const passwordHash = await hash(PASSWORD);
  await prisma.tenant.createMany({ data: [{ id: 'tenant-a', name: 'Acme' }, { id: 'tenant-b', name: 'Borealis' }] });
  await prisma.user.createMany({
    data: [
      { id: 'u-mgr-a', tenantId: 'tenant-a', email: 'manager@a.test', passwordHash, role: 'manager' },
      { id: 'u-mgr-a2', tenantId: 'tenant-a', email: 'manager2@a.test', passwordHash, role: 'manager' },
      { id: 'u-view-a', tenantId: 'tenant-a', email: 'viewer@a.test', passwordHash, role: 'viewer' },
      { id: 'u-mgr-b', tenantId: 'tenant-b', email: 'manager@b.test', passwordHash, role: 'manager' },
    ],
  });

  // The real URL only matters for choosing database-specific behaviour; the Prisma client is injected below.
  const config = { ...testConfig, databaseUrl: isPostgresTest ? POSTGRES_URL! : testConfig.databaseUrl, ...over };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter());
  await configureApp(app, config);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return {
    app,
    prisma,
    async login(email: string) {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: PASSWORD } });
      return res.json().accessToken as string;
    },
    async close() {
      await app.close();
      await prisma.$disconnect();
    },
  };
}
