import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppSettings } from '../application/ports.js';
import { authPlugin, type TokenVerifier } from './plugins/auth.js';
import { registerErrorHandling, sendError } from './plugins/error-handler.js';
import { authRoutes } from './routes/auth.routes.js';
import { reportRoutes } from './routes/report.routes.js';
import { roomRoutes } from './routes/room.routes.js';
import { scanRoutes } from './routes/scan.routes.js';
import type { Services } from './routes/types.js';

export interface AppDeps {
  services: Services;
  settings: AppSettings;
  verifier: TokenVerifier;
  healthCheck: () => Promise<void>;
  corsOrigins: string[];
  authRateLimit: number;
  logger: FastifyServerOptions['logger'];
}

export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    logger: deps.logger,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
    genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
    routerOptions: { ignoreTrailingSlash: true },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  await app.register(helmet, { global: true });
  await app.register(cors, {
    origin: deps.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'OPTIONS'],
    exposedHeaders: ['content-disposition'],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Rate limit exceeded, retry in ${Math.ceil(ctx.ttl / 1000)} s`,
      code: 'RATE_LIMITED',
    }),
  });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });
  await app.register(authPlugin, { verifier: deps.verifier });

  app.get(
    '/health',
    { config: { rateLimit: false }, schema: { response: { 200: z.object({ status: z.literal('ok') }) } } },
    async (_req, reply) => {
      try {
        await deps.healthCheck();
        return { status: 'ok' as const };
      } catch {
        return sendError(reply, 503, 'Database unavailable', 'DB_UNAVAILABLE');
      }
    },
  );

  const routeDeps = { services: deps.services, settings: deps.settings, authRateLimit: deps.authRateLimit };
  await app.register(authRoutes, routeDeps);
  await app.register(roomRoutes, routeDeps);
  await app.register(scanRoutes, routeDeps);
  await app.register(reportRoutes, routeDeps);

  return app;
}
