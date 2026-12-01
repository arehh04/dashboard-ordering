import { isPostgresUrl } from './config';

describe('isPostgresUrl', () => {
  it.each(['postgresql://user:pw@host:5432/db', 'postgres://user:pw@host/db'])('recognises %s', (url) => {
    expect(isPostgresUrl(url)).toBe(true);
  });

  it.each(['file:./dev.db', 'file:/tmp/app.db?connection_limit=1', '', 'unused'])('treats %p as SQLite', (url) => {
    expect(isPostgresUrl(url)).toBe(false);
  });
});
