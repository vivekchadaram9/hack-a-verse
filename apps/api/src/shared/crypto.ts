import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hmacSha256Hex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/** 256-bit unguessable URL-safe invite token */
export function generateInviteToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** 6-digit CSPRNG numeric OTP */
export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function maskEmail(email: string): string {
  const parts = email.trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 1) {
    return `${local}***@${domain}`;
  }
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export interface CandidateJwtClaims {
  sub: string; // campaign_candidate_id
  org_id: string;
  session_id: string;
  jti: string;
  aud: 'candidate';
}

export async function signCandidateJwt(
  secret: string,
  claims: Omit<CandidateJwtClaims, 'aud' | 'jti'>,
  ttlSeconds = 14400
): Promise<{ token: string; jti: string }> {
  const jti = crypto.randomUUID();
  const key = new TextEncoder().encode(secret);
  const token = await new SignJWT({
    org_id: claims.org_id,
    session_id: claims.session_id,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setAudience('candidate')
    .setIssuer('signalbench')
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key);

  return { token, jti };
}

export async function verifyCandidateJwt(
  secret: string,
  token: string
): Promise<CandidateJwtClaims> {
  const key = new TextEncoder().encode(secret);
  const { payload } = await jwtVerify(token, key, {
    audience: 'candidate',
    issuer: 'signalbench',
  });

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.org_id !== 'string' ||
    typeof payload.session_id !== 'string' ||
    typeof payload.jti !== 'string'
  ) {
    throw new Error('Malformed candidate session claims');
  }

  return {
    sub: payload.sub,
    org_id: payload.org_id,
    session_id: payload.session_id,
    jti: payload.jti,
    aud: 'candidate',
  };
}

export interface RecruiterJwtClaims {
  sub: string;
  org_id: string;
  role: 'PLATFORM_SUPER_ADMIN' | 'ORG_ADMIN' | 'RECRUITER' | 'HIRING_MANAGER';
  aud: 'recruiter';
}

export async function signRecruiterJwt(
  secret: string,
  claims: Omit<RecruiterJwtClaims, 'aud'>,
  ttlSeconds = 3600
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    org_id: claims.org_id,
    role: claims.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setAudience('recruiter')
    .setIssuer('signalbench')
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key);
}

export async function verifyRecruiterJwt(
  secret: string,
  token: string
): Promise<RecruiterJwtClaims> {
  const key = new TextEncoder().encode(secret);
  const { payload } = await jwtVerify(token, key, {
    audience: 'recruiter',
    issuer: 'signalbench',
  });

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.org_id !== 'string' ||
    typeof payload.role !== 'string'
  ) {
    throw new Error('Malformed recruiter session claims');
  }

  return {
    sub: payload.sub,
    org_id: payload.org_id,
    role: payload.role as RecruiterJwtClaims['role'],
    aud: 'recruiter',
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const prefix = `sb_live_${crypto.randomBytes(4).toString('hex')}`;
  const secret = crypto.randomBytes(24).toString('base64url');
  const rawKey = `${prefix}_${secret}`;
  return {
    rawKey,
    keyPrefix: prefix,
    keyHash: sha256Hex(rawKey),
  };
}

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('base64url')}`;
}
