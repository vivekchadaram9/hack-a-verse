export const ErrorCodes = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  TENANT_MISMATCH: 'TENANT_MISMATCH',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  INVITE_EXPIRED: 'INVITE_EXPIRED',
  INVITE_ALREADY_SUBMITTED: 'INVITE_ALREADY_SUBMITTED',
  INVITE_REVOKED: 'INVITE_REVOKED',
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_LOCKED: 'OTP_LOCKED',
  EMAIL_MISMATCH: 'EMAIL_MISMATCH',
  SESSION_DEADLINE_EXCEEDED: 'SESSION_DEADLINE_EXCEEDED',
  SESSION_NOT_READY: 'SESSION_NOT_READY',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  SANDBOX_TIMEOUT: 'SANDBOX_TIMEOUT',
  WEBHOOK_SIGNATURE_INVALID: 'WEBHOOK_SIGNATURE_INVALID',
  IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD:
    'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApiMeta {
  request_id: string;
  server_time?: string;
  pagination?: PaginationMeta;
}

export interface ApiErrorBody {
  code: ErrorCode | string;
  message: string;
  details?: Array<Record<string, unknown>>;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorBody;
  meta: ApiMeta;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;
