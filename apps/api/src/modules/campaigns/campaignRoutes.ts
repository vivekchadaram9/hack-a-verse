import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import {
  CampaignConfigurationSchema,
  CreateCampaignSchema,
  ErrorCodes,
  SubmitJdTextSchema,
  UpdateCampaignSchema,
  UpdateSkillsSchema,
} from '@signalbench/contracts';
import { AppConfig } from '../../config/env';
import {
  AssessmentCampaignModel,
  AssessmentModel,
  AssessmentSessionModel,
  CampaignCandidateModel,
  JobDescriptionModel,
  QuestionModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { AppError } from '../../shared/errors';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { ILLMProvider } from '../ai/llmProvider';
import { recordAuditLog, requireRecruiterAuth } from '../auth/authGuard';
import { JobQueueService } from '../jobs/jobQueueService';
import { emitWebhookEvent } from '../webhooks/webhookService';
import { parseUploadedJdBuffer } from './jdParser';

export interface CampaignServiceDeps {
  config: AppConfig;
  llm: ILLMProvider;
  jobs: JobQueueService;
}

export async function processJdExtraction(
  campaignId: string,
  rawText: string,
  sourceType: 'MANUAL' | 'PDF' | 'DOCX' | 'TXT',
  llm: ILLMProvider,
  allowLocalWebhooks: boolean,
  fileMeta?: { file_name: string; file_size_bytes: number }
) {
  await JobDescriptionModel.findOneAndUpdate(
    { campaign_id: campaignId },
    {
      $set: {
        campaign_id: campaignId,
        source_type: sourceType,
        file_name: fileMeta?.file_name ?? '',
        file_size_bytes: fileMeta?.file_size_bytes ?? 0,
        raw_text: rawText,
        extraction_status: 'PROCESSING',
      },
    },
    { upsert: true, new: true }
  );

  await AssessmentCampaignModel.updateOne(
    { _id: campaignId },
    { $set: { status: 'PROCESSING' } }
  );

  const extraction = await llm.extractSkills(rawText);

  const jdDoc = await JobDescriptionModel.findOneAndUpdate(
    { campaign_id: campaignId },
    {
      $set: {
        parsed_summary: extraction.parsed_summary,
        skills: extraction.skills,
        extraction_status: 'COMPLETED',
        extraction_provider: extraction.provider_mode,
      },
    },
    { new: true }
  ).lean();

  const skillTags = extraction.skills.filter((s) => s.is_selected).map((s) => s.name);
  await AssessmentCampaignModel.updateOne(
    { _id: campaignId },
    {
      $set: {
        status: 'READY',
        skill_tags_index: skillTags,
        min_experience_years: extraction.parsed_summary.min_years_exp,
        max_experience_years: extraction.parsed_summary.max_years_exp,
      },
    }
  );

  await emitWebhookEvent(
    'skills.extracted',
    campaignId,
    {
      campaign_id: campaignId,
      skill_count: extraction.skills.length,
      detected_seniority: extraction.parsed_summary.detected_seniority,
      provider_mode: extraction.provider_mode,
    },
    allowLocalWebhooks
  );

  return jdDoc;
}

export async function registerCampaignRoutes(
  app: FastifyInstance,
  deps: CampaignServiceDeps
): Promise<void> {
  const { config, llm, jobs } = deps;

  jobs.registerHandler('JD_EXTRACTION', async (payload) => {
    const campaignId = String(payload.campaign_id);
    const rawText = String(payload.raw_text);
    const sourceType = (payload.source_type as 'MANUAL' | 'PDF' | 'DOCX' | 'TXT') ?? 'MANUAL';
    const fileMeta = payload.file_meta as { file_name: string; file_size_bytes: number } | undefined;
    return processJdExtraction(
      campaignId,
      rawText,
      sourceType,
      llm,
      config.allowLocalWebhooks,
      fileMeta
    );
  });

  app.get('/api/v1/campaigns', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { status, search } = request.query as { status?: string; search?: string };

    const items = await TenantContext.run(claims.org_id, async () => {
      const filter: Record<string, unknown> = {};
      if (status && status !== 'ALL') {
        filter.status = status;
      }
      if (search && search.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { title: { $regex: escaped, $options: 'i' } },
          { job_title: { $regex: escaped, $options: 'i' } },
          { department: { $regex: escaped, $options: 'i' } },
        ];
      }

      const campaigns = await AssessmentCampaignModel.find(filter)
        .sort({ created_at: -1 })
        .lean();

      const campIds = campaigns.map((c) => c._id);
      const [ccDocs, assessments] = await Promise.all([
        CampaignCandidateModel.find({ campaign_id: { $in: campIds } }).lean(),
        AssessmentModel.find({ campaign_id: { $in: campIds } }).lean(),
      ]);

      return campaigns.map((c) => {
        const roster = ccDocs.filter((cc) => cc.campaign_id === c._id);
        const completed = roster.filter((cc) =>
          ['SUBMITTED', 'COMPLETED', 'REPORT_READY'].includes(cc.status)
        ).length;
        const inProgress = roster.filter((cc) =>
          ['IN_PROGRESS', 'OTP_VERIFIED', 'EMAIL_VERIFIED', 'READY'].includes(cc.status)
        ).length;
        const assessment = assessments.find((a) => a.campaign_id === c._id);

        return {
          ...c,
          assessment_type: assessment?.assessment_type ?? c.assessment_types ?? 'COMBINED',
          assessment_locked: Boolean(assessment?.is_locked),
          candidate_count: roster.length,
          completed_count: completed,
          in_progress_count: inProgress,
        };
      });
    });

    return reply.send({
      success: true,
      data: { campaigns: items },
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    assertNoUnsafeKeys(request.body);

    const parsed = CreateCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid campaign payload.', [
        { issues: parsed.error.issues },
      ]);
    }

    const created = await TenantContext.run(claims.org_id, async () => {
      const campaignId = crypto.randomUUID();
      const doc = await AssessmentCampaignModel.create({
        _id: campaignId,
        created_by: claims.sub,
        title: parsed.data.title.trim(),
        job_title: (parsed.data.job_title ?? parsed.data.title).trim(),
        department: parsed.data.department?.trim() || 'Engineering',
        target_seniority: parsed.data.target_seniority,
        assessment_types: parsed.data.assessment_type,
        duration_minutes: parsed.data.duration_minutes,
        candidate_instructions: parsed.data.candidate_instructions ?? '',
        min_experience_years: parsed.data.min_experience_years ?? 0,
        max_experience_years: parsed.data.max_experience_years ?? 8,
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
          enable_screen_share: true,
          enable_camera_proctoring: true,
          enable_mic_check: true,
        },
      });

      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'CAMPAIGN_CREATED',
        resourceType: 'campaign',
        resourceId: campaignId,
        ipAddress: request.ip,
      });

      await emitWebhookEvent(
        'campaign.created',
        campaignId,
        {
          campaign_id: campaignId,
          external_campaign_id: doc.external_campaign_id,
          title: doc.title,
          status: doc.status,
        },
        config.allowLocalWebhooks
      );

      return doc.toObject();
    });

    return reply.status(201).send({
      success: true,
      data: created,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { id } = request.params as { id: string };

    const detail = await TenantContext.run(claims.org_id, async () => {
      const campaign = await AssessmentCampaignModel.findById(id).lean();
      if (!campaign) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
      }

      const [jd, assessment, roster] = await Promise.all([
        JobDescriptionModel.findOne({ campaign_id: id }).lean(),
        AssessmentModel.findOne({ campaign_id: id }).lean(),
        CampaignCandidateModel.find({ campaign_id: id }).lean(),
      ]);

      const questions = assessment
        ? await QuestionModel.find({ assessment_id: assessment._id })
            .sort({ display_order: 1, variant_group: 1 })
            .lean()
        : [];

      const activeSessions = await AssessmentSessionModel.countDocuments({
        campaign_candidate_id: { $in: roster.map((r) => r._id) },
        status: { $in: ['IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT'] },
      });

      return {
        campaign,
        job_description: jd,
        assessment,
        questions,
        active_session_count: activeSessions,
        candidate_count: roster.length,
      };
    });

    return reply.send({
      success: true,
      data: detail,
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = UpdateCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid campaign update payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const updateFields: Record<string, unknown> = { ...parsed.data };
      if (parsed.data.assessment_type) {
        updateFields.assessment_types = parsed.data.assessment_type;
      }
      if (parsed.data.scheduled_start_at) {
        updateFields.scheduled_start_at = new Date(parsed.data.scheduled_start_at);
      }
      if (parsed.data.scheduled_end_at) {
        updateFields.scheduled_end_at = new Date(parsed.data.scheduled_end_at);
      }

      const doc = await AssessmentCampaignModel.findByIdAndUpdate(
        id,
        { $set: updateFields },
        { new: true }
      ).lean();

      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
      }

      if (parsed.data.assessment_type) {
        await AssessmentModel.updateOne(
          { campaign_id: id },
          { $set: { assessment_type: parsed.data.assessment_type } }
        );
      }

      await emitWebhookEvent(
        'campaign.updated',
        id,
        { campaign_id: id, status: doc.status, title: doc.title },
        config.allowLocalWebhooks
      );

      return doc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns/:id/jd', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };

    const campaignExists = await TenantContext.run(claims.org_id, async () =>
      AssessmentCampaignModel.findById(id).lean()
    );
    if (!campaignExists) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
    }

    let rawText = '';
    let sourceType: 'MANUAL' | 'PDF' | 'DOCX' | 'TXT' = 'MANUAL';
    let fileMeta: { file_name: string; file_size_bytes: number } | undefined;
    let runAsync = true;

    if (request.isMultipart()) {
      const filePart = await request.file();
      if (!filePart) {
        throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Missing JD file upload.');
      }
      const buffer = await filePart.toBuffer();
      const parsedFile = await parseUploadedJdBuffer(
        buffer,
        filePart.filename,
        filePart.mimetype
      );
      rawText = parsedFile.raw_text;
      sourceType = parsedFile.source_type;
      fileMeta = {
        file_name: parsedFile.file_name,
        file_size_bytes: parsedFile.file_size_bytes,
      };
      const syncQuery = (request.query as { sync?: string })?.sync;
      if (syncQuery === 'true') runAsync = false;
    } else {
      assertNoUnsafeKeys(request.body);
      const parsed = SubmitJdTextSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'JD text must be 30–50,000 characters.');
      }
      rawText = parsed.data.raw_text.trim();
      sourceType = parsed.data.source_type;
      runAsync = parsed.data.async;
    }

    const jobRes = await TenantContext.run(claims.org_id, async () => {
      await JobDescriptionModel.findOneAndUpdate(
        { campaign_id: id },
        {
          $set: {
            campaign_id: id,
            source_type: sourceType,
            file_name: fileMeta?.file_name ?? '',
            file_size_bytes: fileMeta?.file_size_bytes ?? 0,
            raw_text: rawText,
            extraction_status: 'PENDING',
          },
        },
        { upsert: true }
      );

      return jobs.enqueue(
        'JD_EXTRACTION',
        id,
        {
          campaign_id: id,
          raw_text: rawText,
          source_type: sourceType,
          file_meta: fileMeta,
        },
        { syncWait: !runAsync }
      );
    });

    if (runAsync) {
      return reply.status(202).send({
        success: true,
        data: {
          job_id: jobRes.job_id,
          status: jobRes.status,
          campaign_id: id,
          source_type: sourceType,
        },
        meta: { request_id: request.id },
      });
    }

    return reply.send({
      success: true,
      data: {
        job_id: jobRes.job_id,
        status: jobRes.status,
        job_description: jobRes.result,
      },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/jd', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { id } = request.params as { id: string };

    const jd = await TenantContext.run(claims.org_id, async () =>
      JobDescriptionModel.findOne({ campaign_id: id }).lean()
    );

    return reply.send({
      success: true,
      data: jd,
      meta: { request_id: request.id },
    });
  });

  app.put('/api/v1/campaigns/:id/skills', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = UpdateSkillsSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid skill configuration payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const normalizedSkills = parsed.data.skills.map((s) => ({
        ...s,
        skill_id: s.skill_id || crypto.randomUUID(),
      }));

      const jd = await JobDescriptionModel.findOneAndUpdate(
        { campaign_id: id },
        {
          $set: {
            skills: normalizedSkills,
            extraction_status: 'COMPLETED',
          },
          $setOnInsert: {
            source_type: 'MANUAL',
            raw_text: 'Manual skill configuration',
          },
        },
        { upsert: true, new: true }
      ).lean();

      const campUpdates: Record<string, unknown> = {
        skill_tags_index: normalizedSkills.filter((s) => s.is_selected).map((s) => s.name),
      };
      if (parsed.data.min_experience_years !== undefined) {
        campUpdates.min_experience_years = parsed.data.min_experience_years;
      }
      if (parsed.data.max_experience_years !== undefined) {
        campUpdates.max_experience_years = parsed.data.max_experience_years;
      }
      if (parsed.data.target_seniority) {
        campUpdates.target_seniority = parsed.data.target_seniority;
      }

      await AssessmentCampaignModel.updateOne({ _id: id }, { $set: campUpdates });

      return jd;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  app.put('/api/v1/campaigns/:id/configuration', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = CampaignConfigurationSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid assessment configuration.', [
        { issues: parsed.error.issues },
      ]);
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const existingAssess = await AssessmentModel.findOne({ campaign_id: id });
      if (existingAssess?.is_locked) {
        const activeCount = await AssessmentSessionModel.countDocuments({
          assessment_id: existingAssess._id,
          status: { $in: ['IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT'] },
        });
        if (activeCount > 0) {
          throw new AppError(
            409,
            ErrorCodes.VALIDATION_ERROR,
            'Assessment configuration is locked because active candidate sessions exist.'
          );
        }
      }

      const assessment = await AssessmentModel.findOneAndUpdate(
        { campaign_id: id },
        {
          $set: {
            assessment_type: parsed.data.assessment_type,
            configuration: parsed.data.coding_config,
            coding_config: parsed.data.coding_config,
            psychometric_config: parsed.data.psychometric_config ?? {
              duration_minutes: parsed.data.coding_config.psychometric_soft_minutes ?? 15,
              question_count: 40,
              dimensions: ['DOM', 'EXT', 'PAT', 'FRM', 'DEC', 'ADP', 'LED', 'COL'],
              report_visibility: 'RECRUITER_ONLY',
            },
          },
        },
        { upsert: true, new: true }
      ).lean();

      await AssessmentCampaignModel.updateOne(
        { _id: id },
        {
          $set: {
            assessment_types: parsed.data.assessment_type,
            duration_minutes:
              (parsed.data.coding_config.coding_duration_minutes ?? 0) +
              (parsed.data.psychometric_config?.duration_minutes ??
                parsed.data.coding_config.psychometric_soft_minutes ??
                0),
          },
        }
      );

      return assessment;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });
}
