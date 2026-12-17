import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FileStorage } from '../../application/ports.js';
import { Errors } from '../../domain/errors.js';

/** Private buckets, written with the service role, read via signed URLs. */
export class SupabaseStorage implements FileStorage {
  private readonly client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void> {
    const { error } = await this.client.storage.from(bucket).upload(path, body, { contentType, upsert: true });
    if (error) throw Errors.unavailable(`Storage upload failed: ${error.message}`);
  }

  async signedUrl(bucket: string, path: string, expiresInSeconds: number): Promise<string | null> {
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
    return error ? null : data.signedUrl;
  }
}

/** Used when no service role key is configured (local development / tests). */
export class DisabledStorage implements FileStorage {
  async upload(): Promise<void> {
    throw Errors.unavailable('File storage is not configured (SUPABASE_SERVICE_ROLE_KEY missing)');
  }
  async signedUrl(): Promise<string | null> {
    return null;
  }
}
