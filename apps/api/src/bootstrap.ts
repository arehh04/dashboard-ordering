import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { AppExceptionFilter } from './common/app-exception.filter';
import { AppConfig } from './infrastructure/config';

export const createAdapter = () => new FastifyAdapter({ trustProxy: true });

const LOGIN_ROUTE = '/api/auth/login';

export async function configureApp(app: NestFastifyApplication, config: AppConfig) {
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AppExceptionFilter());
  const fastify = app.getHttpAdapter().getInstance();

  // Explicit allow-list; no wildcard.
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'If-Match'],
  });

  // Per-IP limit on the login route only (per-account lockout lives in AuthService).
  fastify.addHook('onRoute', (route) => {
    if (route.url === LOGIN_ROUTE && route.method === 'POST') {
      route.config = { ...(route.config as object), rateLimit: { max: config.loginIpLimit, timeWindow: '1 minute' } };
    }
  });
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_req, ctx) => {
      const err = new Error('Too many requests. Try again later.') as Error & { statusCode: number };
      err.statusCode = ctx.statusCode;
      return err;
    },
  });
}
