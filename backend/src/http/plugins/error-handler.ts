import { STATUS_CODES } from 'node:http';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { DomainError, type DomainErrorKind } from '../../domain/errors.js';

const STATUS_BY_KIND: Record<DomainErrorKind, number> = {
  validation: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
};

/** Every error leaves the API as `{ statusCode, error, message, code? }`. */
export function sendError(reply: FastifyReply, statusCode: number, message: string, code?: string) {
  return reply.status(statusCode).send({
    statusCode,
    error: STATUS_CODES[statusCode] ?? 'Error',
    message,
    ...(code ? { code } : {}),
  });
}

export function registerErrorHandling(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const message = error.validation
        .slice(0, 5)
        .map((v) => {
          const field = v.instancePath.replace(/^\//, '').replace(/\//g, '.');
          return field ? `${field}: ${v.message}` : (v.message ?? 'Invalid value');
        })
        .join('; ');
      return sendError(reply, 400, `Invalid ${error.validationContext ?? 'request'} — ${message}`, 'VALIDATION_FAILED');
    }

    if (error instanceof DomainError) {
      return sendError(reply, STATUS_BY_KIND[error.kind], error.message, error.code);
    }

    if (isResponseSerializationError(error)) {
      request.log.error({ err: error, issues: error.cause.issues }, 'response failed its schema');
      return sendError(reply, 500, 'Internal Server Error', 'INTERNAL');
    }

    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      return sendError(reply, 500, 'Internal Server Error', 'INTERNAL');
    }
    // Fastify's own 4xx (invalid JSON, payload too large, rate limit, …)
    return sendError(reply, status, error.message, error.code);
  });

  app.setNotFoundHandler((request, reply) =>
    sendError(reply, 404, `Route ${request.method} ${request.url.split('?')[0]} not found`, 'ROUTE_NOT_FOUND'),
  );
}
