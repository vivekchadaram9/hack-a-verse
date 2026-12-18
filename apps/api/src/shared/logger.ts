import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'password',
      'password_hash',
      'otp',
      'otp_code',
      'otp_hash',
      'source_code',
      'signing_secret',
      'signing_secret_encrypted',
      'MONGODB_URI',
      '*.otp',
      '*.otp_code',
      '*.source_code',
      '*.authorization',
    ],
    censor: '[REDACTED]',
  },
});
