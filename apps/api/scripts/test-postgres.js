// Runs the API test suite against a real PostgreSQL.
//
//   TEST_POSTGRES_URL=postgresql://postgres:test@localhost:5432/postgres pnpm test:postgres
//
// The Prisma provider is fixed in the schema file, so this derives a PostgreSQL copy of
// prisma/schema.prisma (one line differs), generates a client from it, and runs Jest. The SQLite
// client is regenerated afterwards, so `pnpm test` keeps working.
const { execSync } = require('child_process');
const { mkdirSync, readFileSync, writeFileSync } = require('fs');
const { join } = require('path');

if (!process.env.TEST_POSTGRES_URL) {
  console.error('Set TEST_POSTGRES_URL to a PostgreSQL admin URL, for example postgresql://postgres:test@localhost:5432/postgres');
  process.exit(1);
}

const root = join(__dirname, '..');
const outDir = join(root, 'prisma', 'generated');
const pgSchema = join(outDir, 'schema.postgres.prisma');

const source = readFileSync(join(root, 'prisma', 'schema.prisma'), 'utf8');
if (!/provider\s*=\s*"sqlite"/.test(source)) throw new Error('prisma/schema.prisma no longer uses the sqlite provider; update this script');
mkdirSync(outDir, { recursive: true });
writeFileSync(pgSchema, source.replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"'));

const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });
let code = 0;
try {
  run(`npx prisma generate --schema "${pgSchema}"`);
  run(`npx jest --runInBand ${process.argv.slice(2).join(' ')}`);
} catch {
  code = 1;
} finally {
  run('npx prisma generate');
}
process.exit(code);
