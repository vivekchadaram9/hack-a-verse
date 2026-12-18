import { FastifyRequest } from 'fastify';
import { ErrorCodes, RoleCode } from '@signalbench/contracts';
import { AppConfig } from '../../config/env';
import { ApiKeyModel, AuditLogModel } from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { RecruiterJwtClaims, sha256Hex, verifyRecruiterJwt } from '../../shared/crypto';
import { AppError } from '../../shared/errors';
import { IKVStore } from '../../shared/kvStore';

export async function requireRecruiterAuth(
  request: FastifyRequest,
  config: AppConfig,
  allowedRoles?: RoleCode[]
): Promise<RecruiterJwtClaims> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Missing authorization bearer token.');
  }

  let claims: RecruiterJwtClaims;
  try {
    claims = await verifyRecruiterJwt(config.jwtSecret, authHeader.slice(7).trim());
  } catch {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Invalid or expired authorization token.');
  }

  if (allowedRoles && !allowedRoles.includes(claims.role)) {
    throw new AppError(
      403,
      ErrorCodes.FORBIDDEN,
      `Role ${claims.role} is not permitted to perform this action.`
    );
  }

  return claims;
}

export interface ApiKeyAuthContext {
  api_key_id: string;
  org_id: string;
  scopes: string[];
  key_prefix: string;
}

export async function requireApiKeyAuth(
  request: FastifyRequest,
  requiredScope: string
): Promise<ApiKeyAuthContext> {
  const rawKey = request.headers['x-api-key'];
  if (typeof rawKey !== 'string' || !rawKey.startsWith('sb_live_')) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Missing or malformed X-API-Key header.');
  }

  const keyHash = sha256Hex(rawKey.trim());
  const keyDoc = await ApiKeyModel.findOne({ key_hash: keyHash }, null, {
    bypassTenantScope: true,
  } as any).lean();

  if (!keyDoc || keyDoc.status !== 'ACTIVE') {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'API key is invalid or revoked.');
  }

  if (keyDoc.expires_at && new Date(keyDoc.expires_at).getTime() < Date.now()) {
    throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'API key has expired.');
  }

  if (!keyDoc.scopes.includes(requiredScope)) {
    throw new AppError(
      403,
      ErrorCodes.FORBIDDEN,
      `API key lacks required scope: ${requiredScope}`
    );
  }

  await TenantContext.run(keyDoc.organisation_id, async () => {
    await ApiKeyModel.updateOne({ _id: keyDoc._id }, { $set: { last_used_at: new Date() } });
  });

  return {
    api_key_id: keyDoc._id,
    org_id: keyDoc.organisation_id,
    scopes: keyDoc.scopes,
    key_prefix: keyDoc.key_prefix,
  };
}

export async function enforceRateLimit(
  kv: IKVStore,
  bucketKey: string,
  limit: number,
  windowSeconds: number
): Promise<void> {
  const { count, ttlSeconds } = await kv.incrWithTtl(bucketKey, windowSeconds);
  if (count > limit) {
    throw new AppError(
      429,
      ErrorCodes.RATE_LIMITED,
      `Rate limit exceeded. Retry in ${ttlSeconds} seconds.`
    );
  }
}

export async function recordAuditLog(params: {
  actorType: 'USER' | 'CANDIDATE' | 'API_KEY' | 'SYSTEM';
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  await AuditLogModel.create({
    actor_type: params.actorType,
    actor_id: params.actorId,
    action: params.action,
    resource_type: params.resourceType,
    resource_id: params.resourceId,
    metadata: params.metadata ?? {},
    ip_address: params.ipAddress ?? '',
  });
}
