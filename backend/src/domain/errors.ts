/**
 * Domain errors carry a stable machine code and a kind. The HTTP layer maps
 * kinds to status codes; nothing below it knows about HTTP.
 */
export type DomainErrorKind =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'unavailable';

export class DomainError extends Error {
  constructor(
    readonly kind: DomainErrorKind,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const Errors = {
  validation: (message: string, code = 'VALIDATION_FAILED') => new DomainError('validation', code, message),
  unauthorized: (message = 'Authentication required', code = 'UNAUTHORIZED') =>
    new DomainError('unauthorized', code, message),
  forbidden: (message = 'You do not have permission to do this', code = 'FORBIDDEN') =>
    new DomainError('forbidden', code, message),
  notFound: (entity: string) => new DomainError('not_found', 'NOT_FOUND', `${entity} not found`),
  conflict: (message: string, code = 'CONFLICT') => new DomainError('conflict', code, message),
  unavailable: (message: string) => new DomainError('unavailable', 'SERVICE_UNAVAILABLE', message),
} as const;
