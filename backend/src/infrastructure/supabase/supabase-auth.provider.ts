import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthProvider, AuthSession } from '../../application/ports.js';
import { Errors } from '../../domain/errors.js';

const toSession = (s: Session): AuthSession => ({
  accessToken: s.access_token,
  refreshToken: s.refresh_token,
  expiresAt: s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in,
  userId: s.user.id,
});

export class SupabaseAuthProvider implements AuthProvider {
  private readonly client: SupabaseClient;

  constructor(
    url: string,
    anonKey: string,
    private readonly resetRedirectUrl?: string,
  ) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async register(input: { name: string; email: string; password: string }) {
    const { data, error } = await this.client.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { name: input.name } },
    });
    if (error) {
      if (error.code === 'user_already_exists' || /already registered/i.test(error.message)) {
        throw Errors.conflict('An account with this email already exists', 'EMAIL_TAKEN');
      }
      if (error.code === 'weak_password') throw Errors.validation(error.message, 'WEAK_PASSWORD');
      throw this.upstream(error);
    }
    return { session: data.session ? toSession(data.session) : null };
  }

  async login(input: { email: string; password: string }): Promise<AuthSession> {
    const { data, error } = await this.client.auth.signInWithPassword(input);
    if (error || !data.session) {
      if (error?.code === 'email_not_confirmed') {
        throw Errors.unauthorized('Please confirm your email address first', 'EMAIL_NOT_CONFIRMED');
      }
      if (!error || error.status === 400) throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      throw this.upstream(error);
    }
    return toSession(data.session);
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const { data, error } = await this.client.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) throw Errors.unauthorized('Session expired', 'SESSION_EXPIRED');
    return toSession(data.session);
  }

  async sendPasswordReset(email: string): Promise<void> {
    const { error } = await this.client.auth.resetPasswordForEmail(email, {
      ...(this.resetRedirectUrl ? { redirectTo: this.resetRedirectUrl } : {}),
    });
    if (error) throw this.upstream(error);
  }

  private upstream(error: { status?: number; message: string }) {
    if (error.status === 429) return Errors.unavailable('Too many requests to the auth service, try again shortly');
    return Errors.unavailable('Authentication service error');
  }
}
