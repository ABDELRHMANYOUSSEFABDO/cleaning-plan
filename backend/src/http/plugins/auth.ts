import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { isAdmin, type Principal } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';

export interface TokenVerifier {
  verify(token: string): Promise<Principal>;
}

declare module 'fastify' {
  interface FastifyRequest {
    principal: Principal | null;
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/** Reads the principal set by `authenticate`; throws if the route forgot the hook. */
export function principalOf(request: FastifyRequest): Principal {
  if (!request.principal) throw Errors.unauthorized();
  return request.principal;
}

export const authPlugin = fp<{ verifier: TokenVerifier }>(
  async (app, { verifier }) => {
    app.decorateRequest('principal', null);

    app.decorate('authenticate', async (request: FastifyRequest) => {
      const header = request.headers.authorization;
      if (!header?.startsWith('Bearer ')) throw Errors.unauthorized('Missing bearer token', 'MISSING_TOKEN');
      request.principal = await verifier.verify(header.slice(7).trim());
    });

    app.decorate('requireAdmin', async (request: FastifyRequest) => {
      if (!isAdmin(principalOf(request))) throw Errors.forbidden('Admin role required');
    });
  },
  { name: 'auth' },
);
