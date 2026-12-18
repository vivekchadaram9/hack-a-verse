import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ConfirmCandidatesImportSchema,
  CreateApiKeySchema,
  CreateCampaignSchema,
  CreateWebhookEndpointSchema,
  ErrorCodes,
  GenerateQuestionsSchema,
  ScheduleCampaignSchema,
  SubmitJdTextSchema,
  UpdateCampaignSchema,
} from '@signalbench/contracts';
import { AppConfig } from '../../config/env';
import {
  ApiKeyModel,
  AssessmentCampaignModel,
  AssessmentModel,
  AssessmentReportModel,
  CampaignCandidateModel,
  CandidateModel,
  IdempotencyKeyModel,
  JobDescriptionModel,
  WebhookDeliveryModel,
  WebhookEndpointModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import {
  generateApiKey,
  generateWebhookSecret,
  sha256Hex,
} from '../../shared/crypto';
import { AppError } from '../../shared/errors';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { ILLMProvider } from '../ai/llmProvider';
import { generateAndValidateAssessmentQuestions } from '../assessments/questionEngineService';
import {
  recordAuditLog,
  requireApiKeyAuth,
  requireRecruiterAuth,
} from '../auth/authGuard';
import { processJdExtraction } from '../campaigns/campaignRoutes';
import { enrollCandidatesIntoCampaign } from '../candidates/recruiterCandidateRoutes';
import { ICodeRunner } from '../execution/sandboxRunner';
import { JobQueueService } from '../jobs/jobQueueService';
import {
  emitWebhookEvent,
  isAllowedWebhookUrl,
  manualRetryWebhookDelivery,
} from '../webhooks/webhookService';

async function withIdempotency<T>(
  orgId: string,
  idempotencyKeyHeader: unknown,
  body: unknown,
  fn: () => Promise<{ status: number; body: T }>
): Promise<{ status: number; body: T }> {
  if (typeof idempotencyKeyHeader !== 'string' || !idempotencyKeyHeader.trim()) {
    return fn();
  }

  const key = idempotencyKeyHeader.trim().slice(0, 128);
  const requestHash = sha256Hex(JSON.stringify(body ?? {}));

  const existing = await TenantContext.run(orgId, async () =>
    IdempotencyKeyModel.findOne({ idempotency_key: key }).lean()
  );

  if (existing) {
    if (existing.request_hash !== requestHash) {
      throw new AppError(
        409,
        ErrorCodes.IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD,
        'Idempotency-Key reused with a different request payload.'
      );
    }
    return { status: existing.response_status, body: existing.response_body as T };
  }

  const result = await fn();
  await TenantContext.run(orgId, async () => {
    await IdempotencyKeyModel.create({
      idempotency_key: key,
      request_hash: requestHash,
      response_status: result.status,
      response_body: result.body,
      expires_at: new Date(Date.now() + 24 * 3600 * 1000),
    });
  });

  return result;
}

const RescheduleSchema = z
  .object({
    expires_at: z.string().datetime(),
    scheduled_start_at: z.string().datetime().optional(),
  })
  .strict();

export async function registerIntegrationRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    llm: ILLMProvider;
    codeRunner: ICodeRunner;
    jobs: JobQueueService;
  }
): Promise<void> {
  const { config, llm, codeRunner, jobs } = deps;

  // =========================================================================
  // 1. RECRUITER / ADMIN API KEY & WEBHOOK MANAGEMENT
  // =========================================================================
  app.get('/api/v1/integrations/api-keys', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const keys = await TenantContext.run(claims.org_id, async () =>
      ApiKeyModel.find({}, { key_hash: 0 }).sort({ created_at: -1 }).lean()
    );
    return reply.send({ success: true, data: { api_keys: keys }, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/api-keys', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    assertNoUnsafeKeys(request.body);
    const parsed = CreateApiKeySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid API key payload.');
    }

    const generated = generateApiKey();
    const doc = await TenantContext.run(claims.org_id, async () => {
      const created = await ApiKeyModel.create({
        created_by: claims.sub,
        name: parsed.data.name,
        key_prefix: generated.keyPrefix,
        key_hash: generated.keyHash,
        scopes: parsed.data.scopes,
        expires_at: new Date(Date.now() + parsed.data.expires_in_days * 86400 * 1000),
      });
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'API_KEY_CREATED',
        resourceType: 'api_key',
        resourceId: created._id,
        metadata: { name: created.name, scopes: created.scopes },
        ipAddress: request.ip,
      });
      return created.toObject();
    });

    return reply.status(201).send({
      success: true,
      data: {
        _id: doc._id,
        name: doc.name,
        key_prefix: doc.key_prefix,
        raw_key: generated.rawKey, // Shown once!
        scopes: doc.scopes,
        expires_at: doc.expires_at,
      },
      meta: { request_id: request.id },
    });
  });

  app.delete('/api/v1/integrations/api-keys/:keyId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN']);
    const { keyId } = request.params as { keyId: string };

    await TenantContext.run(claims.org_id, async () => {
      const doc = await ApiKeyModel.findByIdAndUpdate(
        keyId,
        { $set: { status: 'REVOKED' } },
        { new: true }
      ).lean();
      if (!doc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'API key not found.');
    });

    return reply.send({ success: true, data: { revoked: true }, meta: { request_id: request.id } });
  });

  app.get('/api/v1/integrations/webhooks', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const endpoints = await TenantContext.run(claims.org_id, async () => {
      const rows = await WebhookEndpointModel.find({}).sort({ created_at: -1 }).lean();
      return rows.map((r) => ({
        ...r,
        signing_secret: `${r.signing_secret.slice(0, 10)}••••••••`,
      }));
    });
    return reply.send({ success: true, data: { webhooks: endpoints }, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/webhooks', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    assertNoUnsafeKeys(request.body);
    const parsed = CreateWebhookEndpointSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid webhook endpoint configuration.');
    }

    if (!isAllowedWebhookUrl(parsed.data.url, config.allowLocalWebhooks)) {
      throw new AppError(
        422,
        ErrorCodes.VALIDATION_ERROR,
        'Webhook URL rejected by SSRF / HTTPS security policy.'
      );
    }

    const secret = generateWebhookSecret();
    const created = await TenantContext.run(claims.org_id, async () => {
      const doc = await WebhookEndpointModel.create({
        url: parsed.data.url,
        description: parsed.data.description ?? '',
        subscribed_events: parsed.data.subscribed_events,
        event_version: parsed.data.event_version,
        signing_secret: secret,
        is_active: true,
      });
      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'WEBHOOK_ENDPOINT_CREATED',
        resourceType: 'webhook_endpoint',
        resourceId: doc._id,
        metadata: { url: doc.url, events: doc.subscribed_events },
        ipAddress: request.ip,
      });
      return doc.toObject();
    });

    return reply.status(201).send({
      success: true,
      data: {
        ...created,
        signing_secret: secret, // Shown once!
      },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/integrations/webhooks/:endpointId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { endpointId } = request.params as { endpointId: string };
    assertNoUnsafeKeys(request.body);
    const body = request.body as { is_active?: boolean; subscribed_events?: string[] };

    const updated = await TenantContext.run(claims.org_id, async () => {
      const patch: Record<string, unknown> = {};
      if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;
      if (Array.isArray(body.subscribed_events)) patch.subscribed_events = body.subscribed_events;
      const doc = await WebhookEndpointModel.findByIdAndUpdate(
        endpointId,
        { $set: patch },
        { new: true }
      ).lean();
      if (!doc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Webhook endpoint not found.');
      return { ...doc, signing_secret: `${doc.signing_secret.slice(0, 10)}••••••••` };
    });

    return reply.send({ success: true, data: updated, meta: { request_id: request.id } });
  });

  app.delete('/api/v1/integrations/webhooks/:endpointId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { endpointId } = request.params as { endpointId: string };

    await TenantContext.run(claims.org_id, async () => {
      const res = await WebhookEndpointModel.deleteOne({ _id: endpointId });
      if (res.deletedCount === 0) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Webhook endpoint not found.');
      }
    });

    return reply.send({ success: true, data: { deleted: true }, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/webhooks/:endpointId/test', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { endpointId } = request.params as { endpointId: string };

    const result = await TenantContext.run(claims.org_id, async () => {
      const ep = await WebhookEndpointModel.findById(endpointId).lean();
      if (!ep) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Webhook endpoint not found.');
      if (!isAllowedWebhookUrl(ep.url, config.allowLocalWebhooks)) {
        throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Webhook URL rejected by SSRF policy.');
      }
      const { deliverSingleWebhook } = await import('../webhooks/webhookService');
      const eventId = `evt_ping_${crypto.randomUUID().replace(/-/g, '')}`;
      return deliverSingleWebhook(
        eventId,
        (ep.subscribed_events?.[0] as any) ?? 'campaign.created',
        ep._id,
        ep.url,
        ep.signing_secret,
        { ping: true, message: 'WelHire Test Labs webhook connectivity test' },
        1,
        1
      );
    });

    return reply.send({ success: true, data: result, meta: { request_id: request.id } });
  });

  app.get('/api/v1/integrations/webhooks/deliveries', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const deliveries = await TenantContext.run(claims.org_id, async () =>
      WebhookDeliveryModel.find({}).sort({ created_at: -1 }).limit(50).lean()
    );
    return reply.send({ success: true, data: { deliveries }, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/webhooks/deliveries/:delId/retry', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { delId } = request.params as { delId: string };

    const delivery = await TenantContext.run(claims.org_id, async () => {
      try {
        return await manualRetryWebhookDelivery(delId, config.allowLocalWebhooks);
      } catch (err) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, (err as Error).message);
      }
    });

    return reply.send({ success: true, data: delivery, meta: { request_id: request.id } });
  });

  // =========================================================================
  // 2. PUBLIC VERSIONED EXTERNAL ATS / WELHIRE INTEGRATION APIs (X-API-Key)
  // =========================================================================
  app.post('/api/v1/integrations/campaigns', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'campaigns:write');
    assertNoUnsafeKeys(request.body);
    const parsed = CreateCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid campaign payload.');
    }

    const res = await withIdempotency(
      apiAuth.org_id,
      request.headers['idempotency-key'],
      request.body,
      async () =>
        TenantContext.run(apiAuth.org_id, async () => {
          const campaignId = crypto.randomUUID();
          const doc = await AssessmentCampaignModel.create({
            _id: campaignId,
            created_by: apiAuth.api_key_id,
            title: parsed.data.title.trim(),
            job_title: (parsed.data.job_title ?? parsed.data.title).trim(),
            department: parsed.data.department ?? 'Engineering',
            target_seniority: parsed.data.target_seniority,
            assessment_types: parsed.data.assessment_type,
            duration_minutes: parsed.data.duration_minutes,
            candidate_instructions: parsed.data.candidate_instructions ?? '',
            external_campaign_id: parsed.data.external_campaign_id ?? null,
            status: 'DRAFT',
          });

          await AssessmentModel.create({
            _id: crypto.randomUUID(),
            campaign_id: campaignId,
            assessment_type: parsed.data.assessment_type,
            title: `${doc.title} Assessment`,
            status: 'DRAFT',
            configuration: {
              difficulty: 'MEDIUM',
              coding_duration_minutes:
                parsed.data.assessment_type === 'PSYCHOMETRIC' ? 0 : parsed.data.duration_minutes,
              psychometric_soft_minutes: parsed.data.assessment_type === 'CODING' ? 0 : 15,
              allowed_languages: ['typescript', 'python'],
              enable_tab_monitoring: true,
            },
          });

          await emitWebhookEvent(
            'campaign.created',
            campaignId,
            {
              campaign_id: campaignId,
              external_campaign_id: doc.external_campaign_id,
              title: doc.title,
            },
            config.allowLocalWebhooks
          );

          return {
            status: 201,
            body: {
              success: true,
              data: doc.toObject(),
              meta: { request_id: request.id },
            },
          };
        })
    );

    return reply.status(res.status).send(res.body);
  });

  app.patch('/api/v1/integrations/campaigns/:campaignId', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'campaigns:write');
    const { campaignId } = request.params as { campaignId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = UpdateCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid campaign update.');
    }

    const updated = await TenantContext.run(apiAuth.org_id, async () => {
      const doc = await AssessmentCampaignModel.findByIdAndUpdate(
        campaignId,
        { $set: parsed.data },
        { new: true }
      ).lean();
      if (!doc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
      await emitWebhookEvent(
        'campaign.updated',
        campaignId,
        { campaign_id: campaignId, external_campaign_id: doc.external_campaign_id, status: doc.status },
        config.allowLocalWebhooks
      );
      return doc;
    });

    return reply.send({ success: true, data: updated, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/campaigns/:campaignId/jd', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'campaigns:write');
    const { campaignId } = request.params as { campaignId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = SubmitJdTextSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid JD payload.');
    }

    const jd = await TenantContext.run(apiAuth.org_id, async () => {
      const camp = await AssessmentCampaignModel.findById(campaignId).lean();
      if (!camp) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
      return processJdExtraction(
        campaignId,
        parsed.data.raw_text,
        parsed.data.source_type,
        llm,
        config.allowLocalWebhooks
      );
    });

    return reply.send({ success: true, data: jd, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/campaigns/:campaignId/generate', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'campaigns:write');
    const { campaignId } = request.params as { campaignId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = GenerateQuestionsSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid generation options.');
    }

    const generated = await TenantContext.run(apiAuth.org_id, async () =>
      generateAndValidateAssessmentQuestions({
        campaignId,
        questionCount: parsed.data.question_count,
        variantCountPerSlot: parsed.data.variant_count_per_slot,
        difficulty: parsed.data.difficulty,
        allowedLanguages: parsed.data.allowed_languages,
        llm,
        codeRunner,
        allowLocalWebhooks: config.allowLocalWebhooks,
      })
    );

    return reply.send({
      success: true,
      data: {
        assessment_id: generated.assessment_id,
        question_count: generated.questions.length,
        validated_count: generated.questions.filter((q) => q.reference_validated).length,
      },
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/integrations/campaigns/:campaignId/candidates', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'candidates:write');
    const { campaignId } = request.params as { campaignId: string };
    assertNoUnsafeKeys(request.body);

    const schema = ConfirmCandidatesImportSchema.extend({
      suppress_email: z.boolean().default(false),
      expires_in_hours: z.number().int().min(1).max(720).default(72),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid candidate enrollment payload.');
    }

    const res = await withIdempotency(
      apiAuth.org_id,
      request.headers['idempotency-key'],
      request.body,
      async () =>
        TenantContext.run(apiAuth.org_id, async () => {
          const enrolled = await enrollCandidatesIntoCampaign({
            campaignId,
            candidates: parsed.data.candidates,
            defaultAssessmentType: parsed.data.default_assessment_type,
            expiresInHours: parsed.data.expires_in_hours,
            allowLocalWebhooks: config.allowLocalWebhooks,
          });
          return {
            status: 201,
            body: {
              success: true,
              data: { enrolled },
              meta: { request_id: request.id },
            },
          };
        })
    );

    return reply.status(res.status).send(res.body);
  });

  app.post('/api/v1/integrations/campaigns/:campaignId/schedule', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'candidates:write');
    const { campaignId } = request.params as { campaignId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = ScheduleCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid schedule payload.');
    }

    const data = await TenantContext.run(apiAuth.org_id, async () => {
      const expiresAt = new Date(parsed.data.expires_at);
      const filter: Record<string, unknown> = { campaign_id: campaignId };
      if (parsed.data.campaign_candidate_ids?.length) {
        filter._id = { $in: parsed.data.campaign_candidate_ids };
      }
      await CampaignCandidateModel.updateMany(filter, {
        $set: { expires_at: expiresAt, status: 'INVITED', invite_sent_at: new Date() },
      });
      await AssessmentCampaignModel.updateOne(
        { _id: campaignId },
        { $set: { status: 'ACTIVE', scheduled_end_at: expiresAt } }
      );
      await emitWebhookEvent(
        'assessment.scheduled',
        campaignId,
        { campaign_id: campaignId, expires_at: expiresAt.toISOString() },
        config.allowLocalWebhooks
      );
      return { scheduled: true, expires_at: expiresAt.toISOString() };
    });

    return reply.send({ success: true, data, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/assessments/:ccId/reschedule', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'candidates:write');
    const { ccId } = request.params as { ccId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = RescheduleSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid reschedule payload.');
    }

    const doc = await TenantContext.run(apiAuth.org_id, async () => {
      const updated = await CampaignCandidateModel.findByIdAndUpdate(
        ccId,
        { $set: { expires_at: new Date(parsed.data.expires_at) } },
        { new: true }
      ).lean();
      if (!updated) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate assessment not found.');
      return updated;
    });

    return reply.send({ success: true, data: doc, meta: { request_id: request.id } });
  });

  app.post('/api/v1/integrations/assessments/:ccId/cancel', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'candidates:write');
    const { ccId } = request.params as { ccId: string };

    const doc = await TenantContext.run(apiAuth.org_id, async () => {
      const updated = await CampaignCandidateModel.findByIdAndUpdate(
        ccId,
        { $set: { status: 'CANCELLED', cancelled_at: new Date() } },
        { new: true }
      ).lean();
      if (!updated) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate assessment not found.');
      await emitWebhookEvent(
        'assessment.cancelled',
        ccId,
        { campaign_id: updated.campaign_id, campaign_candidate_id: ccId },
        config.allowLocalWebhooks
      );
      return updated;
    });

    return reply.send({ success: true, data: doc, meta: { request_id: request.id } });
  });

  app.get('/api/v1/integrations/campaigns/:campaignId/status', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'campaigns:read');
    const { campaignId } = request.params as { campaignId: string };

    const statusData = await TenantContext.run(apiAuth.org_id, async () => {
      const [camp, roster] = await Promise.all([
        AssessmentCampaignModel.findById(campaignId).lean(),
        CampaignCandidateModel.find({ campaign_id: campaignId }).lean(),
      ]);
      if (!camp) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');

      const counts: Record<string, number> = {};
      for (const r of roster) {
        counts[r.status] = (counts[r.status] ?? 0) + 1;
      }

      return {
        campaign_id: camp._id,
        external_campaign_id: camp.external_campaign_id,
        status: camp.status,
        total_candidates: roster.length,
        status_breakdown: counts,
      };
    });

    return reply.send({ success: true, data: statusData, meta: { request_id: request.id } });
  });

  app.get('/api/v1/integrations/campaigns/:campaignId/results', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'reports:read');
    const { campaignId } = request.params as { campaignId: string };

    const results = await TenantContext.run(apiAuth.org_id, async () => {
      const roster = await CampaignCandidateModel.find({ campaign_id: campaignId }).lean();
      const ccIds = roster.map((r) => r._id);
      const [reports, cands] = await Promise.all([
        AssessmentReportModel.find({ campaign_candidate_id: { $in: ccIds } }).lean(),
        CandidateModel.find({ _id: { $in: roster.map((r) => r.candidate_id) } }).lean(),
      ]);
      const candMap = new Map(cands.map((c) => [c._id, c]));
      const repMap = new Map(reports.map((r) => [r.campaign_candidate_id, r]));

      return roster.map((r) => {
        const c = candMap.get(r.candidate_id);
        const rep = repMap.get(r._id);
        return {
          campaign_candidate_id: r._id,
          external_candidate_id: c?.external_candidate_id ?? null,
          candidate_number: c?.candidate_number ?? '',
          status: r.status,
          coding_score_pct: rep?.coding_score_pct ?? null,
          report_id: rep?._id ?? null,
          generated_at: rep?.generated_at ?? null,
        };
      });
    });

    return reply.send({ success: true, data: { results }, meta: { request_id: request.id } });
  });

  app.get('/api/v1/integrations/reports/:campaignCandidateId', async (request, reply) => {
    const apiAuth = await requireApiKeyAuth(request, 'reports:read');
    const { campaignCandidateId } = request.params as { campaignCandidateId: string };

    const report = await TenantContext.run(apiAuth.org_id, async () => {
      const doc = await AssessmentReportModel.findOne({
        campaign_candidate_id: campaignCandidateId,
      }).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment report not found.');
      }
      return {
        report_id: doc._id,
        campaign_candidate_id: doc.campaign_candidate_id,
        external_candidate_id: doc.external_candidate_id ?? null,
        coding_evaluation: doc.coding_breakdown ?? null,
        psychometric_profile: doc.psychometric_profile ?? null,
        proctoring_summary: doc.proctoring_summary,
        generated_at: doc.generated_at,
      };
    });

    return reply.send({ success: true, data: report, meta: { request_id: request.id } });
  });
}
