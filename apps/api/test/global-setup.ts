import { buildTemplateDb } from './support/test-db';
export default async function globalSetup() {
  buildTemplateDb();
}
