import { createRemoteJWKSet, decodeProtectedHeader, errors as joseErrors, jwtVerify, type JWTPayload } from 'jose';
import { ROLES, type Principal, type Role } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';

export interface RoleLookup {
  roleOf(userId: string): Promise<Role | null>;
}

export interface JwtVerifierOptions {
  supabaseUrl: string;
  /** Legacy HS256 secret; when absent the project's JWKS is used. */
  jwtSecret?: string;
  roleLookup: RoleLookup;
}

/**
 * Verifies Supabase access tokens locally — no network call per request.
 * JWKS keys are fetched once and cached by `jose`. The role comes from the
 * `user_role` claim (access-token hook) with a cached DB fallback.
 */
export class JwtVerifier {
  private readonly issuer: string;
  private readonly key: Uint8Array | ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly opts: JwtVerifierOptions) {
    const base = opts.supabaseUrl.replace(/\/+$/, '');
    this.issuer = `${base}/auth/v1`;
    this.key = opts.jwtSecret
      ? new TextEncoder().encode(opts.jwtSecret)
      : createRemoteJWKSet(new URL(`${this.issuer}/.well-known/jwks.json`), { cooldownDuration: 60_000 });
  }

  async verify(token: string): Promise<Principal> {
    if (token.length > 4096) throw Errors.unauthorized('Invalid access token', 'INVALID_TOKEN');
    let alg: string | undefined;
    try {
      alg = decodeProtectedHeader(token).alg;
    } catch {
      throw Errors.unauthorized('Invalid access token', 'INVALID_TOKEN');
    }
    // A legacy-secret project with no secret configured is a setup error, not a bad token.
    if (alg === 'HS256' && !(this.key instanceof Uint8Array)) {
      throw Errors.unavailable('Server misconfigured: this Supabase project signs tokens with the legacy JWT secret — set SUPABASE_JWT_SECRET');
    }

    let payload: JWTPayload;
    try {
      const options = { issuer: this.issuer, audience: 'authenticated', clockTolerance: 5, requiredClaims: ['exp', 'sub'] };
      // Explicit allow-lists: never accept "none" or an algorithm swap.
      ({ payload } =
        this.key instanceof Uint8Array
          ? await jwtVerify(token, this.key, { ...options, algorithms: ['HS256'] })
          : await jwtVerify(token, this.key, { ...options, algorithms: ['ES256', 'RS256', 'EdDSA'] }));
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) throw Errors.unauthorized('Session expired', 'TOKEN_EXPIRED');
      throw Errors.unauthorized('Invalid access token', 'INVALID_TOKEN');
    }
    const userId = payload.sub;
    if (!userId) throw Errors.unauthorized('Invalid access token', 'INVALID_TOKEN');

    const claimed = (payload as { user_role?: unknown }).user_role;
    const role = isRole(claimed) ? claimed : await this.opts.roleLookup.roleOf(userId);
    if (!role) throw Errors.unauthorized('No profile for this account', 'PROFILE_MISSING');
    return { userId, role };
  }
}

const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);
