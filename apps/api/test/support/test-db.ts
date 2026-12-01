import { execSync } from 'child_process';
import { copyFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';

const apiDir = join(__dirname, '..', '..');
const dir = join(__dirname, '..', '.tmp');
const template = join(dir, 'template.db');

/**
 * Set TEST_POSTGRES_URL (an admin URL such as postgresql://postgres:test@localhost:5432/postgres)
 * to run the whole suite against PostgreSQL instead of SQLite. `pnpm test:postgres` does the rest.
 */
export const POSTGRES_URL = process.env.TEST_POSTGRES_URL;
export const isPostgresTest = Boolean(POSTGRES_URL);
export const POSTGRES_SCHEMA = join(apiDir, 'prisma', 'generated', 'schema.postgres.prisma');

const PG_PREFIX = 'dashtest_';
const PG_TEMPLATE = `${PG_PREFIX}template`;

const urlFor = (database: string) => {
  const u = new URL(POSTGRES_URL!);
  u.pathname = `/${database}`;
  return u.toString();
};

async function withAdmin<T>(fn: (admin: PrismaClient) => Promise<T>): Promise<T> {
  const admin = new PrismaClient({ datasourceUrl: urlFor('postgres') });
  try {
    return await fn(admin);
  } finally {
    await admin.$disconnect();
  }
}

/** Removes every database this suite created, including the template. */
export async function dropTestDatabases() {
  if (!isPostgresTest) return;
  await withAdmin(async (admin) => {
    const rows = await admin.$queryRawUnsafe<{ datname: string }[]>(
      `SELECT datname FROM pg_database WHERE datname LIKE '${PG_PREFIX}%'`,
    );
    for (const { datname } of rows) await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
  });
}

/** Builds the schema once (jest globalSetup). Each test then gets its own copy of the template. */
export async function buildTemplateDb() {
  if (isPostgresTest) {
    await dropTestDatabases();
    await withAdmin((admin) => admin.$executeRawUnsafe(`CREATE DATABASE "${PG_TEMPLATE}"`));
    execSync(`npx prisma db push --skip-generate --schema "${POSTGRES_SCHEMA}"`, {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: urlFor(PG_TEMPLATE) },
      stdio: 'pipe',
    });
    return;
  }
  mkdirSync(dir, { recursive: true });
  rmSync(template, { force: true });
  execSync('npx prisma db push --skip-generate', {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: `file:${template}` },
    stdio: 'ignore',
  });
}

let n = 0;
export async function createTestPrisma() {
  if (isPostgresTest) {
    const name = `${PG_PREFIX}${process.pid}_${Date.now()}_${n++}`;
    await withAdmin((admin) => admin.$executeRawUnsafe(`CREATE DATABASE "${name}" TEMPLATE "${PG_TEMPLATE}"`));
    const prisma = new PrismaClient({ datasourceUrl: urlFor(name) });
    await prisma.$connect();
    return prisma;
  }
  const file = join(dir, `t-${process.pid}-${Date.now()}-${n++}.db`);
  copyFileSync(template, file);
  const prisma = new PrismaClient({ datasourceUrl: `file:${file}?connection_limit=1` });
  await prisma.$connect();
  return prisma;
}
