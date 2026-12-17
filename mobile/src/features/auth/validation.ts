import { z } from 'zod';
import type { StringKey } from '@/i18n/strings';

/** Messages are translation keys; screens render them with t(). */
const msg = (k: StringKey) => k;
const email = z.email(msg('vEmail')).trim().toLowerCase();

export const loginSchema = z.object({
  email,
  password: z.string().min(1, msg('vPassword')),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, msg('vName')).max(120),
  email,
  password: z.string().min(8, msg('vPasswordLen')).max(72),
});

export const forgotSchema = z.object({ email });

export type FieldErrors<T> = Partial<Record<keyof T, StringKey>>;

/** Returns parsed data or per-field messages (first issue per field). */
export function validate<S extends z.ZodType>(schema: S, values: unknown) {
  const result = schema.safeParse(values);
  if (result.success) return { data: result.data as z.infer<S>, errors: null };
  const errors: Record<string, StringKey> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] ??= issue.message as StringKey;
  }
  return { data: null, errors: errors as FieldErrors<z.infer<S>> };
}
