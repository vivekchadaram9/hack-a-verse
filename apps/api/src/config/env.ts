import fs from 'node:fs';
import path from 'node:path';

function loadApiEnvFile(): void {
  if (process.env.NODE_ENV === 'test') {
    return;
  }
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      if (typeof (process as any).loadEnvFile === 'function') {
        (process as any).loadEnvFile(envPath);
      }
      break;
    }
  }
}

loadApiEnvFile();

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  jwtSecret: string;
  otpHmacSecret: string;
  mongodbUri?: string;
  redisUrl?: string;
  sandboxMode: 'auto' | 'docker' | 'subprocess';
  corsOrigins: string[];
  enableDevDemoRoutes: boolean;
  smtpHost?: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom: string;
  allowLocalWebhooks: boolean;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const jwtSecret =
    process.env.JWT_SECRET ??
    (nodeEnv === 'production'
      ? (() => {
          throw new Error('JWT_SECRET must be set in production');
        })()
      : 'welhire-test-labs-dev-jwt-secret-change-in-prod-min-32');

  const otpHmacSecret =
    process.env.OTP_HMAC_SECRET ??
    (nodeEnv === 'production'
      ? (() => {
          throw new Error('OTP_HMAC_SECRET must be set in production');
        })()
      : 'welhire-test-labs-dev-otp-hmac-secret-change-in-prod');

  const smtpPort = Number(process.env.SMTP_PORT ?? 587);
        console.log(process.env.SMTP_USER, process.env.SMTP_PASS);
  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '0.0.0.0',
    nodeEnv,
    jwtSecret,
    otpHmacSecret,
    mongodbUri: process.env.MONGODB_URI,
    redisUrl: process.env.REDIS_URL,
    sandboxMode: (process.env.SANDBOX_MODE as AppConfig['sandboxMode']) ?? 'auto',
    corsOrigins: (
      process.env.CORS_ORIGIN ??
      'http://localhost:3002,http://localhost:3001,http://localhost:3003'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    enableDevDemoRoutes:
      process.env.ENABLE_DEV_DEMO_ROUTES !== undefined
        ? process.env.ENABLE_DEV_DEMO_ROUTES === 'true'
        : nodeEnv !== 'production',
    smtpHost: process.env.SMTP_HOST,
    smtpPort,
    smtpSecure:
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === 'true'
        : smtpPort === 465,
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS,
    smtpFrom:
      process.env.SMTP_FROM ??
      process.env.SMTP_USER ??
      'assessments@welhire-testsuite.local',
    allowLocalWebhooks:
      process.env.ALLOW_LOCAL_WEBHOOKS === 'true' || nodeEnv !== 'production',
  };
}
