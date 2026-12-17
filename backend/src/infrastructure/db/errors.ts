import { DomainError, Errors } from '../../domain/errors.js';

interface PgErrorLike {
  name?: string;
  code?: string;
  constraint_name?: string;
  message?: string;
}

const isPgError = (e: unknown): e is PgErrorLike =>
  typeof e === 'object' && e !== null && (e as PgErrorLike).name === 'PostgresError';

/** Translate database errors into domain errors so callers never see SQL details. */
export function translateDbError(error: unknown): unknown {
  if (error instanceof DomainError || !isPgError(error)) return error;
  const constraint = error.constraint_name ?? '';
  switch (error.code) {
    case '23505':
      if (constraint === 'rooms_name_floor_unique') {
        return Errors.conflict('A room with this name already exists on that floor', 'ROOM_EXISTS');
      }
      return Errors.conflict('This record already exists');
    case '23503':
      return Errors.validation('A referenced record does not exist', 'INVALID_REFERENCE');
    case '23514':
      if (constraint === 'scans_not_future') return Errors.validation('Scan time is in the future', 'SCAN_TIME_IN_FUTURE');
      if (constraint === 'scans_not_stale') return Errors.validation('This offline scan is too old to sync', 'SCAN_TOO_OLD');
      if (constraint === 'schedules_window_order') return Errors.validation('The window must end after it starts');
      return Errors.validation('Invalid value', 'CONSTRAINT_VIOLATION');
    case '22P02':
    case '22007':
    case '22008':
      return Errors.validation('Invalid input value');
    case '42501':
      return Errors.forbidden(error.message?.startsWith('permission denied') ? undefined : error.message);
    case '57014':
      return Errors.unavailable('The database query timed out');
    default:
      return error;
  }
}
