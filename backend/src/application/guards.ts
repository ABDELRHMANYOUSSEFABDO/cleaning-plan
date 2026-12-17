import { isAdmin, type Principal } from '../domain/entities.js';
import { Errors } from '../domain/errors.js';

/** Application-level authorization (the HTTP layer and RLS enforce it too). */
export function assertAdmin(principal: Principal): void {
  if (!isAdmin(principal)) throw Errors.forbidden('Admin role required');
}
