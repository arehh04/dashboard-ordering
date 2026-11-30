import { z, ZodType } from 'zod';
import { AppError } from './errors';

/** Validates untrusted input against a shared contract schema; failures become 400 VALIDATION_ERROR. */
export function parse<T extends ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new AppError(
    'VALIDATION_ERROR',
    'Validation failed',
    result.error.issues.map((i) => ({ path: i.path.join('.') || '(root)', message: i.message })),
  );
}
