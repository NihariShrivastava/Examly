import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodError } from 'zod';

export function apiError(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  details?: unknown,
) {
  return c.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status,
  );
}

export function zodValidationError(c: Context, err: ZodError) {
  return apiError(
    c,
    400,
    'VALIDATION_ERROR',
    err.errors.map((e) => `${e.path.join('.') || 'input'}: ${e.message}`).join('; '),
    err.flatten(),
  );
}
