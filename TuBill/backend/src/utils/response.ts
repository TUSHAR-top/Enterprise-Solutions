import { Context } from 'hono';
import { ContentfulStatusCode } from 'hono/utils/http-status';

export function ok<T>(c: Context, data: T, message?: string, status: ContentfulStatusCode = 200) {
  return c.json(
    {
      success: true,
      data,
      ...(message ? { message } : {})
    },
    status
  );
}

export function fail(
  c: Context,
  code: string,
  message: string,
  status: ContentfulStatusCode = 400,
  details?: unknown
) {
  return c.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {})
      }
    },
    status
  );
}
