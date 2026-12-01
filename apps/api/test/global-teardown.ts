import { dropTestDatabases } from './support/test-db';
/** PostgreSQL only: drop the per-test databases. SQLite files live in an ignored folder. */
export default async function globalTeardown() {
  await dropTestDatabases();
}
