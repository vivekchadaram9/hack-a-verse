import { AppError } from './errors';
import { ErrorCodes } from '@signalbench/contracts';

/**
 * Recursively asserts that user-supplied objects do not contain MongoDB operator keys
 * starting with `$` or keys containing `.` (NoSQL injection defense).
 */
export function assertNoUnsafeKeys(value: unknown, path = 'body'): void {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoUnsafeKeys(value[i], `${path}[${i}]`);
    }
    return;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.')) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        `Disallowed key syntax detected in ${path}`
      );
    }
    assertNoUnsafeKeys(record[key], `${path}.${key}`);
  }
}
