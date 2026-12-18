import { ErrorCode, ErrorCodes } from '@signalbench/contracts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode | string;
  public readonly details?: Array<Record<string, unknown>>;

  constructor(
    statusCode: number,
    code: ErrorCode | string,
    message: string,
    details?: Array<Record<string, unknown>>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.name = 'AppError';
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

export function badRequest(message: string, details?: Array<Record<string, unknown>>): AppError {
  return new AppError(422, ErrorCodes.VALIDATION_ERROR, message, details);
}
