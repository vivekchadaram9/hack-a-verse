import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CreateTeamUserSchema,
  ErrorCodes,
  LoginSchema,
  RegisterOrgSchema,
} from '@signalbench/contracts';
import { AppConfig } from '../../config/env';
import { OrganisationModel, UserModel } from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { hashPassword, signRecruiterJwt, verifyPassword } from '../../shared/crypto';
import { AppError } from '../../shared/errors';
import { IKVStore } from '../../shared/kvStore';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { enforceRateLimit, recordAuditLog, requireRecruiterAuth } from './authGuard';
import { INotificationService } from '../notifications/notificationService';

const UpdateTeamUserSchema = z
  .object({
    role: z.enum(['ORG_ADMIN', 'RECRUITER', 'HIRING_MANAGER']).optional(),
    status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  })
  .strict();

const ConfigureSmtpSchema = z
  .object({
    host: z.string().min(2).max(200),
    port: z.number().int().min(1).max(65535),
    secure: z.boolean(),
    user: z.string().min(1).max(320),
    pass: z.string().min(1).max(320),
    from: z.string().min(3).max(320),
  })
  .strict();

const UpdateOrgSettingsSchema = z
  .object({
    name: z.string().min(2).max(150).optional(),
    industry: z.string().max(80).optional(),
    support_email: z.string().email().max(320).optional(),
    data_retention_days: z.number().int().min(30).max(1825).optional(),
  })
  .strict();

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  config: AppConfig,
  kv: IKVStore,
  notifications?: INotificationService
): Promise<void> {
  app.post('/api/v1/auth/register-org', async (request, reply) => {
    await enforceRateLimit(kv, `rl:register:${request.ip}`, 20, 600);
    assertNoUnsafeKeys(request.body);

    const parsed = RegisterOrgSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid registration payload.', [
        { issues: parsed.error.issues },
      ]);
    }

    const emailLower = parsed.data.email.trim().toLowerCase();
    const existingUser = await UserModel.findOne({ email_lower: emailLower }, null, {
      bypassTenantScope: true,
    } as any).lean();
    if (existingUser) {
      throw new AppError(409, ErrorCodes.VALIDATION_ERROR, 'An account with this email already exists.');
    }

    const orgId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    const org = await OrganisationModel.create({
      _id: orgId,
      name: parsed.data.organisation_name.trim(),
      slug: slugify(parsed.data.organisation_name),
      industry: parsed.data.industry?.trim() || 'Technology',
      plan_tier: 'STARTER',
      data_retention_days: 180,
      support_email: emailLower,
      status: 'ACTIVE',
    });

    await TenantContext.run(orgId, async () => {
      await UserModel.create({
        _id: userId,
        organisation_id: orgId,
        role: 'ORG_ADMIN',
        email_lower: emailLower,
        full_name: parsed.data.full_name.trim(),
        password_hash: hashPassword(parsed.data.password),
        status: 'ACTIVE',
        last_login_at: new Date(),
      });

      await recordAuditLog({
        actorType: 'USER',
        actorId: userId,
        action: 'ORG_REGISTERED',
        resourceType: 'organisation',
        resourceId: orgId,
        ipAddress: request.ip,
      });
    });

    const accessToken = await signRecruiterJwt(config.jwtSecret, {
      sub: userId,
      org_id: orgId,
      role: 'ORG_ADMIN',
    });

    return reply.status(201).send({
      success: true,
      data: {
        access_token: accessToken,
        user: {
          user_id: userId,
          full_name: parsed.data.full_name.trim(),
          email: emailLower,
          role: 'ORG_ADMIN',
        },
        organisation: {
          organisation_id: org._id,
          name: org.name,
          slug: org.slug,
          plan_tier: org.plan_tier,
        },
      },
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    await enforceRateLimit(kv, `rl:login:${request.ip}`, 30, 300);
    assertNoUnsafeKeys(request.body);

    const parsed = LoginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid login payload.');
    }

    const emailLower = parsed.data.email.trim().toLowerCase();
    const user = await UserModel.findOne({ email_lower: emailLower }, null, {
      bypassTenantScope: true,
    } as any);

    if (!user || user.status !== 'ACTIVE' || !verifyPassword(parsed.data.password, user.password_hash)) {
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Invalid email or password.');
    }

    const org = await OrganisationModel.findById(user.organisation_id).lean();
    if (!org || org.status !== 'ACTIVE') {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'Organisation is suspended or inactive.');
    }

    await TenantContext.run(user.organisation_id, async () => {
      user.last_login_at = new Date();
      await user.save();
    });

    const accessToken = await signRecruiterJwt(config.jwtSecret, {
      sub: user._id,
      org_id: user.organisation_id,
      role: user.role,
    });

    return reply.send({
      success: true,
      data: {
        access_token: accessToken,
        user: {
          user_id: user._id,
          full_name: user.full_name,
          email: user.email_lower,
          role: user.role,
        },
        organisation: {
          organisation_id: org._id,
          name: org.name,
          slug: org.slug,
          plan_tier: org.plan_tier,
        },
      },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/auth/me', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const [org, user] = await Promise.all([
      OrganisationModel.findById(claims.org_id).lean(),
      TenantContext.run(claims.org_id, async () => UserModel.findById(claims.sub).lean()),
    ]);

    return reply.send({
      success: true,
      data: {
        user: {
          user_id: claims.sub,
          full_name: user?.full_name ?? 'Workspace Recruiter',
          email: user?.email_lower ?? '',
          role: claims.role,
        },
        organisation: org
          ? {
              organisation_id: org._id,
              name: org.name,
              slug: org.slug,
              plan_tier: org.plan_tier,
              support_email: org.support_email,
              data_retention_days: org.data_retention_days,
            }
          : null,
      },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/org/settings', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER', 'HIRING_MANAGER']);
    const org = await OrganisationModel.findById(claims.org_id).lean();
    if (!org) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Organisation not found.');
    }
    return reply.send({
      success: true,
      data: org,
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/org/settings', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    assertNoUnsafeKeys(request.body);
    const parsed = UpdateOrgSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid organisation settings.');
    }

    const updated = await OrganisationModel.findByIdAndUpdate(
      claims.org_id,
      { $set: parsed.data },
      { new: true }
    ).lean();

    await TenantContext.run(claims.org_id, async () => {
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'ORG_SETTINGS_UPDATED',
        resourceType: 'organisation',
        resourceId: claims.org_id,
        metadata: parsed.data,
        ipAddress: request.ip,
      });
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/org/users', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const users = await TenantContext.run(claims.org_id, async () =>
      UserModel.find({}, { password_hash: 0 }).sort({ created_at: -1 }).lean()
    );
    return reply.send({
      success: true,
      data: { users },
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/org/users', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    assertNoUnsafeKeys(request.body);
    const parsed = CreateTeamUserSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid team member payload.');
    }

    const emailLower = parsed.data.email.trim().toLowerCase();
    const created = await TenantContext.run(claims.org_id, async () => {
      const exists = await UserModel.findOne({ email_lower: emailLower }).lean();
      if (exists) {
        throw new AppError(409, ErrorCodes.VALIDATION_ERROR, 'User email already exists in this organisation.');
      }
      const user = await UserModel.create({
        role: parsed.data.role,
        email_lower: emailLower,
        full_name: parsed.data.full_name.trim(),
        password_hash: hashPassword(parsed.data.password ?? crypto.randomBytes(12).toString('hex')),
        status: 'ACTIVE',
      });
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'ORG_USER_CREATED',
        resourceType: 'user',
        resourceId: user._id,
        metadata: { role: user.role, email_lower: emailLower },
        ipAddress: request.ip,
      });
      return user;
    });

    return reply.status(201).send({
      success: true,
      data: {
        _id: created._id,
        full_name: created.full_name,
        email_lower: created.email_lower,
        role: created.role,
        status: created.status,
      },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/org/users/:userId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    const { userId } = request.params as { userId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = UpdateTeamUserSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid user update payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const doc = await UserModel.findByIdAndUpdate(
        userId,
        { $set: parsed.data },
        { new: true, projection: { password_hash: 0 } }
      ).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'User not found.');
      }
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'ORG_USER_UPDATED',
        resourceType: 'user',
        resourceId: userId,
        metadata: parsed.data,
        ipAddress: request.ip,
      });
      return doc;
    });

    return reply.send({ success: true, data: updated, meta: { request_id: request.id } });
  });

  app.get('/api/v1/org/smtp', async (request, reply) => {
    await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    return reply.send({
      success: true,
      data: notifications?.getSmtpStatus() ?? {
        configured: false,
        host: '',
        port: 587,
        secure: false,
        user_masked: '',
        from: '',
      },
      meta: { request_id: request.id },
    });
  });

  app.put('/api/v1/org/smtp', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    assertNoUnsafeKeys(request.body);
    const parsed = ConfigureSmtpSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid SMTP configuration.');
    }
    if (!notifications) {
      throw new AppError(500, ErrorCodes.INTERNAL_ERROR, 'Notification service unavailable.');
    }

    try {
      const normalized = {
        ...parsed.data,
        port: Number(parsed.data.port) || 587,
        secure: Number(parsed.data.port) === 587 ? false : Boolean(parsed.data.secure),
      };
      await notifications.configureSmtp(normalized);
      await OrganisationModel.updateOne(
        { _id: claims.org_id },
        { $set: { smtp_settings: normalized } }
      );
    } catch (err) {
      throw new AppError(
        422,
        ErrorCodes.VALIDATION_ERROR,
        `SMTP verification failed: ${(err as Error).message}`
      );
    }

    await TenantContext.run(claims.org_id, async () => {
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'ORG_SMTP_UPDATED',
        resourceType: 'organisation',
        resourceId: claims.org_id,
        metadata: { host: parsed.data.host, port: parsed.data.port },
        ipAddress: request.ip,
      });
    });

    return reply.send({
      success: true,
      data: notifications.getSmtpStatus(),
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/org/smtp/test', async (request, reply) => {
    await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    assertNoUnsafeKeys(request.body);
    const body = z.object({ to: z.string().email() }).strict().safeParse(request.body);
    if (!body.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Valid recipient email required.');
    }
    if (!notifications) {
      throw new AppError(500, ErrorCodes.INTERNAL_ERROR, 'Notification service unavailable.');
    }
    const result = await notifications.sendTestEmail(body.data.to);
    return reply.send({ success: true, data: result, meta: { request_id: request.id } });
  });
}
