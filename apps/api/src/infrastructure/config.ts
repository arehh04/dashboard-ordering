export interface AppConfig {
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  loginMaxFailures: number;
  loginWindowMs: number;
  loginIpLimit: number;
  proposalTtlMs: number;
}

/** True for a PostgreSQL connection string; anything else (`file:...`) is SQLite. */
export const isPostgresUrl = (url: string) => /^postgres(ql)?:/.test(url);

const DEV_SECRET = 'dev-only-secret-change-me-dev-only-secret';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const jwtSecret = env.JWT_SECRET ?? (nodeEnv === 'production' ? '' : DEV_SECRET);
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters');
  }
  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv,
    databaseUrl: env.DATABASE_URL ?? 'file:./dev.db',
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? '15m',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    loginMaxFailures: 5,
    loginWindowMs: 15 * 60_000,
    loginIpLimit: 10,
    proposalTtlMs: 5 * 60_000,
  };
}
