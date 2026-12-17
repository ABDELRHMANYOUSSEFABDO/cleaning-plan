import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { SessionWithProfile } from '../../application/use-cases/auth.service.js';
import { principalOf } from '../plugins/auth.js';
import { presentProfile } from '../presenters/index.js';
import { errorResponses } from '../schemas/common.js';
import { profileDto, sessionDto } from '../schemas/dto.js';
import type { RouteDeps } from './types.js';

const email = z.email().trim().toLowerCase().max(254);
const password = z.string().min(8, 'Password must be at least 8 characters').max(72);

const presentSession = (s: SessionWithProfile) => ({
  accessToken: s.accessToken,
  refreshToken: s.refreshToken,
  expiresAt: s.expiresAt,
  user: presentProfile(s.profile),
});

export const authRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { services, authRateLimit }) => {
  const rateLimit = { max: authRateLimit, timeWindow: '1 minute' };

  app.post(
    '/auth/register',
    {
      config: { rateLimit },
      schema: {
        body: z.object({ name: z.string().trim().min(1).max(120), email, password }),
        response: {
          201: z.object({ requiresEmailConfirmation: z.boolean(), session: sessionDto.nullable() }),
          ...errorResponses,
        },
      },
    },
    async (request, reply) => {
      const result = await services.auth.register(request.body);
      return reply.status(201).send({
        requiresEmailConfirmation: result.requiresEmailConfirmation,
        session: result.session ? presentSession(result.session) : null,
      });
    },
  );

  app.post(
    '/auth/login',
    {
      config: { rateLimit },
      schema: {
        body: z.object({ email, password: z.string().min(1).max(72) }),
        response: { 200: sessionDto, ...errorResponses },
      },
    },
    async (request) => presentSession(await services.auth.login(request.body)),
  );

  app.post(
    '/auth/refresh',
    {
      config: { rateLimit: { max: authRateLimit * 3, timeWindow: '1 minute' } },
      schema: {
        body: z.object({ refreshToken: z.string().min(10).max(512) }),
        response: { 200: sessionDto, ...errorResponses },
      },
    },
    async (request) => presentSession(await services.auth.refresh(request.body.refreshToken)),
  );

  app.post(
    '/auth/forgot-password',
    {
      config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
      schema: {
        body: z.object({ email }),
        response: { 202: z.object({ message: z.string() }), ...errorResponses },
      },
    },
    async (request, reply) => {
      await services.auth.forgotPassword(request.body.email);
      return reply
        .status(202)
        .send({ message: 'If an account exists for this email, a password reset link has been sent.' });
    },
  );

  app.get(
    '/auth/me',
    { onRequest: [app.authenticate], schema: { response: { 200: profileDto, ...errorResponses } } },
    async (request) => presentProfile(await services.auth.me(principalOf(request))),
  );

  app.put(
    '/auth/me/push-token',
    {
      onRequest: [app.authenticate],
      schema: {
        body: z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]+\]$/, 'Not an Expo push token').nullable() }),
        response: { 204: z.null(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await services.auth.setPushToken(principalOf(request), request.body.token);
      return reply.status(204).send(null);
    },
  );
};
