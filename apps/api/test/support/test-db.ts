import { execSync } from 'child_process';
import { copyFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';

const dir = join(__dirname, '..', '.tmp');
const template = join(dir, 'template.db');

/** Builds the schema once (jest globalSetup). Each suite then copies the template. */
export function buildTemplateDb() {
  mkdirSync(dir, { recursive: true });
  rmSync(template, { force: true });
  execSync('npx prisma db push --skip-generate', {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: `file:${template}` },
    stdio: 'ignore',
  });
}

let n = 0;
export async function createTestPrisma() {
  const file = join(dir, `t-${process.pid}-${Date.now()}-${n++}.db`);
  copyFileSync(template, file);
  const prisma = new PrismaClient({ datasourceUrl: `file:${file}?connection_limit=1` });
  await prisma.$connect();
  return prisma;
}
