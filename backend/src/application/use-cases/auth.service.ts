import type { Principal, Profile } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import type { AuthProvider, AuthSession, UnitOfWork } from '../ports.js';

export interface TokenInspector {
  /** Verifies a freshly issued access token and returns its principal. */
  principalFromToken(token: string): Promise<Principal>;
}

export interface SessionWithProfile extends AuthSession {
  profile: Profile;
}

export class AuthService {
  constructor(
    private readonly auth: AuthProvider,
    private readonly uow: UnitOfWork,
    private readonly tokens: TokenInspector,
  ) {}

  async register(input: { name: string; email: string; password: string }) {
    const { session } = await this.auth.register(input);
    if (!session) return { requiresEmailConfirmation: true as const, session: null };
    return { requiresEmailConfirmation: false as const, session: await this.withProfile(session) };
  }

  async login(input: { email: string; password: string }): Promise<SessionWithProfile> {
    return this.withProfile(await this.auth.login(input));
  }

  async refresh(refreshToken: string): Promise<SessionWithProfile> {
    return this.withProfile(await this.auth.refresh(refreshToken));
  }

  async forgotPassword(email: string): Promise<void> {
    // Never reveal whether the account exists.
    await this.auth.sendPasswordReset(email).catch(() => undefined);
  }

  async me(principal: Principal): Promise<Profile> {
    const profile = await this.uow.run(principal, (r) => r.profiles.findById(principal.userId));
    if (!profile) throw Errors.notFound('Profile');
    return profile;
  }

  async setPushToken(principal: Principal, token: string | null): Promise<void> {
    await this.uow.run(principal, (r) => r.profiles.setPushToken(principal.userId, token));
  }

  private async withProfile(session: AuthSession): Promise<SessionWithProfile> {
    const principal = await this.tokens.principalFromToken(session.accessToken);
    return { ...session, profile: await this.me(principal) };
  }
}
