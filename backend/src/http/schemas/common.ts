import { z } from 'zod';

export const isoDateTime = z.iso.datetime({ offset: true });
/** ISO-8601 with offset in, Date out. */
export const dateTimeInput = isoDateTime.transform((v) => new Date(v));

export const idParams = z.object({ id: z.uuid() });

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const optionalRangeQuery = z
  .object({ from: dateTimeInput.optional(), to: dateTimeInput.optional() })
  .refine((v) => (v.from === undefined) === (v.to === undefined), {
    message: '"from" and "to" must be provided together',
  });

export const errorResponse = z.object({
  statusCode: z.number(),
  error: z.string(),
  message: z.string(),
  code: z.string().optional(),
});

/** Standard error responses attached to every route for documentation and serialization. */
export const errorResponses = {
  400: errorResponse,
  401: errorResponse,
  403: errorResponse,
  404: errorResponse,
  409: errorResponse,
  429: errorResponse,
  500: errorResponse,
} as const;

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number(), pageSize: z.number(), hasMore: z.boolean() });
