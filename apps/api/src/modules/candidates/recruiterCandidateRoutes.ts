import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AssessmentTypeSchema,
  ConfirmCandidatesImportSchema,
  ErrorCodes,
  ScheduleCampaignSchema,
} from '@signalbench/contracts';
import { AppConfig } from '../../config/env';
import {
  AssessmentCampaignModel,
  AssessmentModel,
  AssessmentSessionModel,
  CampaignCandidateModel,
  CandidateModel,
  OrganisationModel,
  QuestionModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { generateInviteToken, sha256Hex } from '../../shared/crypto';
import { AppError } from '../../shared/errors';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { recordAuditLog, requireRecruiterAuth } from '../auth/authGuard';
import { JobQueueService } from '../jobs/jobQueueService';
import { INotificationService } from '../notifications/notificationService';
import { emitWebhookEvent } from '../webhooks/webhookService';
import { ILLMProvider } from '../ai/llmProvider';
import { ICodeRunner } from '../execution/sandboxRunner';
import {
  generateAndValidateAssessmentQuestions,
  selectOneVariantPerSlot,
  syncCandidateVariantAssignments,
} from '../assessments/questionEngineService';
import { parseAndValidateCandidateSheet } from './candidateImportService';

const UpdateRosterTypeSchema = z
  .object({
    assigned_assessment_type: AssessmentTypeSchema,
  })
  .strict();

const BulkAssignSchema = z
  .object({
    campaign_candidate_ids: z.array(z.string()).optional(),
    assigned_assessment_type: AssessmentTypeSchema,
  })
  .strict();

/**
 * Assigns equivalent-difficulty variants per blueprint slot across candidates
 * so adjacent candidates receive distinct variants of equal difficulty/rubric.
 */
async function assignEquivalentVariantsForCampaign(
  assessmentId: string,
  candidateIndex: number
): Promise<string[]> {
  return selectOneVariantPerSlot(assessmentId, candidateIndex);
}

export async function enrollCandidatesIntoCampaign(params: {
  campaignId: string;
  candidates: Array<{
    candidate_number?: string;
    full_name: string;
    email: string;
    years_of_experience?: number;
    external_candidate_id?: string;
    assigned_assessment_type?: 'CODING' | 'PSYCHOMETRIC' | 'COMBINED';
  }>;
  defaultAssessmentType?: 'CODING' | 'PSYCHOMETRIC' | 'COMBINED';
  expiresInHours?: number;
  allowLocalWebhooks: boolean;
}) {
  const [campaign, assessment] = await Promise.all([
    AssessmentCampaignModel.findById(params.campaignId).lean(),
    AssessmentModel.findOne({ campaign_id: params.campaignId }).lean(),
  ]);

  if (!campaign) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
  }

  const existingCount = await CampaignCandidateModel.countDocuments({
    campaign_id: params.campaignId,
  });

  const enrolled: Array<{
    campaign_candidate_id: string;
    candidate_id: string;
    candidate_number: string;
    full_name: string;
    email: string;
    years_of_experience: number;
    external_candidate_id: string | null;
    assigned_assessment_type: string;
    invite_token: string;
    invite_url: string;
    status: string;
    deduplicated: boolean;
  }> = [];

  const expiresAt = new Date(
    Date.now() + (params.expiresInHours ?? 168) * 3600 * 1000
  );

  for (let i = 0; i < params.candidates.length; i += 1) {
    const item = params.candidates[i];
    const emailLower = item.email.trim().toLowerCase();
    const candNumber =
      item.candidate_number?.trim() ||
      `CAND${String(existingCount + i + 1).padStart(3, '0')}`;

    let candidateDoc = await CandidateModel.findOne({ email_lower: emailLower });
    if (!candidateDoc) {
      candidateDoc = await CandidateModel.create({
        _id: crypto.randomUUID(),
        candidate_number: candNumber,
        email_lower: emailLower,
        full_name: item.full_name.trim(),
        full_name_lower: item.full_name.trim().toLowerCase(),
        years_of_experience: item.years_of_experience ?? 0,
        external_candidate_id: item.external_candidate_id ?? null,
      });
    } else {
      // Update metadata cleanly without creating duplicate candidate record in same org
      if (item.external_candidate_id && !candidateDoc.external_candidate_id) {
        candidateDoc.external_candidate_id = item.external_candidate_id;
      }
      if (item.years_of_experience !== undefined) {
        candidateDoc.years_of_experience = item.years_of_experience;
      }
      if (item.candidate_number && !candidateDoc.candidate_number) {
        candidateDoc.candidate_number = item.candidate_number;
      }
      await candidateDoc.save();
    }

    const existingEnrollment = await CampaignCandidateModel.findOne({
      campaign_id: params.campaignId,
      candidate_id: candidateDoc._id,
    });

    const assignedType =
      item.assigned_assessment_type ??
      params.defaultAssessmentType ??
      assessment?.assessment_type ??
      campaign.assessment_types ??
      'COMBINED';

    if (existingEnrollment) {
      enrolled.push({
        campaign_candidate_id: existingEnrollment._id,
        candidate_id: candidateDoc._id,
        candidate_number: candidateDoc.candidate_number || candNumber,
        full_name: candidateDoc.full_name,
        email: candidateDoc.email_lower,
        years_of_experience: candidateDoc.years_of_experience ?? 0,
        external_candidate_id: candidateDoc.external_candidate_id ?? null,
        assigned_assessment_type: existingEnrollment.assigned_assessment_type,
        invite_token: '',
        invite_url: '',
        status: existingEnrollment.status,
        deduplicated: true,
      });
      continue;
    }

    const rawToken = generateInviteToken();
    const tokenHash = sha256Hex(rawToken);
    const assignedQuestionIds = assessment
      ? await assignEquivalentVariantsForCampaign(assessment._id, existingCount + i)
      : [];

    const cc = await CampaignCandidateModel.create({
      _id: crypto.randomUUID(),
      campaign_id: params.campaignId,
      candidate_id: candidateDoc._id,
      invite_token_hash: tokenHash,
      invite_token_preview: rawToken,
      expires_at: expiresAt,
      assigned_assessment_type: assignedType,
      assigned_question_ids: assignedQuestionIds,
      status: 'PENDING',
    });

    enrolled.push({
      campaign_candidate_id: cc._id,
      candidate_id: candidateDoc._id,
      candidate_number: candidateDoc.candidate_number || candNumber,
      full_name: candidateDoc.full_name,
      email: candidateDoc.email_lower,
      years_of_experience: candidateDoc.years_of_experience ?? 0,
      external_candidate_id: candidateDoc.external_candidate_id ?? null,
      assigned_assessment_type: cc.assigned_assessment_type,
      invite_token: rawToken,
      invite_url: `/assess/${rawToken}`,
      status: cc.status,
      deduplicated: false,
    });
  }

  await emitWebhookEvent(
    'candidates.imported',
    params.campaignId,
    {
      campaign_id: params.campaignId,
      imported_count: enrolled.filter((e) => !e.deduplicated).length,
      deduplicated_count: enrolled.filter((e) => e.deduplicated).length,
    },
    params.allowLocalWebhooks
  );

  return enrolled;
}

export async function registerRecruiterCandidateRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    notifications: INotificationService;
    jobs: JobQueueService;
    llm?: ILLMProvider;
    codeRunner?: ICodeRunner;
  }
): Promise<void> {
  const { config, notifications, jobs, llm, codeRunner } = deps;

  jobs.registerHandler('CANDIDATE_INVITATIONS', async (payload) => {
    const campaignId = String(payload.campaign_id);
    const ccIds = payload.campaign_candidate_ids as string[];
    const suppressEmail = Boolean(payload.suppress_email);

    const [campaign, org] = await Promise.all([
      AssessmentCampaignModel.findById(campaignId).lean(),
      OrganisationModel.findById(TenantContext.requireOrgId()).lean(),
    ]);

    const roster = await CampaignCandidateModel.find({
      _id: { $in: ccIds },
      campaign_id: campaignId,
    });

    let sentCount = 0;
    let emailSentCount = 0;
    let emailFailedCount = 0;
    const emailErrors: string[] = [];

    for (const cc of roster) {
      const cand = await CandidateModel.findById(cc.candidate_id).lean();
      if (!cand) continue;

      let rawToken = cc.invite_token_preview;
      if (!rawToken) {
        rawToken = generateInviteToken();
        cc.invite_token_hash = sha256Hex(rawToken);
        cc.invite_token_preview = rawToken;
      }

      if (!suppressEmail) {
        const baseCandidateUrl = process.env.CANDIDATE_APP_URL ?? 'http://localhost:3002';
        const mailRes = await notifications.sendInvitationEmail({
          to: cand.email_lower,
          candidateName: cand.full_name,
          campaignTitle: campaign?.title ?? 'Assessment',
          organisationName: org?.name ?? 'WelHire Test Labs',
          inviteUrl: `${baseCandidateUrl}/assess/${rawToken}`,
          expiresAt: new Date(cc.expires_at),
        });
        if (mailRes.delivered) {
          emailSentCount += 1;
        } else {
          emailFailedCount += 1;
          if (mailRes.error && emailErrors.length < 3 && !emailErrors.includes(mailRes.error)) {
            emailErrors.push(mailRes.error);
          }
        }
      }

      cc.status = 'INVITED';
      cc.invite_sent_at = new Date();
      await cc.save();
      sentCount += 1;

      await emitWebhookEvent(
        'assessment.invitation.sent',
        cc._id,
        {
          campaign_id: campaignId,
          campaign_candidate_id: cc._id,
          external_candidate_id: cand.external_candidate_id ?? null,
          status: 'INVITED',
        },
        config.allowLocalWebhooks
      );
    }

    return {
      sent_count: sentCount,
      email_delivery: {
        sent: emailSentCount,
        failed: emailFailedCount,
        errors: emailErrors,
      },
    };
  });

  // Global organisation candidate directory with search & filter
  app.get('/api/v1/candidates', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { search, assessment_type, status, campaign_id } = request.query as {
      search?: string;
      assessment_type?: string;
      status?: string;
      campaign_id?: string;
    };

    const items = await TenantContext.run(claims.org_id, async () => {
      const ccFilter: Record<string, unknown> = {};
      if (campaign_id) ccFilter.campaign_id = campaign_id;
      if (status && status !== 'ALL') ccFilter.status = status;
      if (assessment_type && assessment_type !== 'ALL') {
        ccFilter.assigned_assessment_type = assessment_type;
      }

      const [enrollments, campaigns, candidates] = await Promise.all([
        CampaignCandidateModel.find(ccFilter).sort({ created_at: -1 }).lean(),
        AssessmentCampaignModel.find({}).lean(),
        CandidateModel.find({}).lean(),
      ]);

      const campById = new Map(campaigns.map((c) => [c._id, c]));
      const candById = new Map(candidates.map((c) => [c._id, c]));

      let rows = enrollments.map((cc) => {
        const cand = candById.get(cc.candidate_id);
        const camp = campById.get(cc.campaign_id);
        return {
          campaign_candidate_id: cc._id,
          campaign_id: cc.campaign_id,
          campaign_title: camp?.title ?? 'Campaign',
          job_title: camp?.job_title || camp?.title || '',
          candidate_id: cc.candidate_id,
          candidate_number: cand?.candidate_number ?? '',
          full_name: cand?.full_name ?? 'Candidate',
          email: cand?.email_lower ?? '',
          years_of_experience: cand?.years_of_experience ?? 0,
          external_candidate_id: cand?.external_candidate_id ?? null,
          assigned_assessment_type: cc.assigned_assessment_type,
          status: cc.status,
          invite_url: cc.invite_token_preview ? `/assess/${cc.invite_token_preview}` : '',
          expires_at: cc.expires_at,
          invite_sent_at: cc.invite_sent_at,
        };
      });

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        rows = rows.filter(
          (r) =>
            r.full_name.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.candidate_number.toLowerCase().includes(q) ||
            r.campaign_title.toLowerCase().includes(q) ||
            r.job_title.toLowerCase().includes(q)
        );
      }

      return rows;
    });

    return reply.send({
      success: true,
      data: { candidates: items },
      meta: { request_id: request.id },
    });
  });

  // Preview Excel / CSV import without mutating DB
  app.post('/api/v1/campaigns/:id/candidates/import-preview', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };

    const campaignExists = await TenantContext.run(claims.org_id, async () =>
      AssessmentCampaignModel.findById(id).lean()
    );
    if (!campaignExists) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');
    }

    const filePart = await request.file();
    if (!filePart) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Missing .xlsx or .csv file upload.');
    }
    const buffer = await filePart.toBuffer();
    const preview = parseAndValidateCandidateSheet(buffer, filePart.filename);

    // Also detect duplicates already enrolled in this campaign
    const existingStatus = await TenantContext.run(claims.org_id, async () => {
      const emails = preview.valid_rows.map((r) => r.email);
      const existingCands = await CandidateModel.find({ email_lower: { $in: emails } }).lean();
      const existingIds = existingCands.map((c) => c._id);
      const enrolled = await CampaignCandidateModel.find({
        campaign_id: id,
        candidate_id: { $in: existingIds },
      }).lean();
      const enrolledCandIds = new Set(enrolled.map((e) => e.candidate_id));
      return new Set(
        existingCands.filter((c) => enrolledCandIds.has(c._id)).map((c) => c.email_lower)
      );
    });

    return reply.send({
      success: true,
      data: {
        ...preview,
        already_in_campaign_emails: Array.from(existingStatus),
      },
      meta: { request_id: request.id },
    });
  });

  // Confirm bulk or manual candidate enrollment
  app.post('/api/v1/campaigns/:id/candidates/confirm', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = ConfirmCandidatesImportSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid candidate import payload.', [
        { issues: parsed.error.issues },
      ]);
    }

    const enrolled = await TenantContext.run(claims.org_id, async () => {
      const res = await enrollCandidatesIntoCampaign({
        campaignId: id,
        candidates: parsed.data.candidates,
        defaultAssessmentType: parsed.data.default_assessment_type,
        allowLocalWebhooks: config.allowLocalWebhooks,
      });

      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'CANDIDATES_ENROLLED',
        resourceType: 'campaign',
        resourceId: id,
        metadata: { count: res.length },
        ipAddress: request.ip,
      });
      return res;
    });

    return reply.status(201).send({
      success: true,
      data: {
        enrolled,
        imported_count: enrolled.filter((e) => !e.deduplicated).length,
        deduplicated_count: enrolled.filter((e) => e.deduplicated).length,
      },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/candidates', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { id } = request.params as { id: string };

    const roster = await TenantContext.run(claims.org_id, async () => {
      const enrollments = await CampaignCandidateModel.find({ campaign_id: id })
        .sort({ created_at: -1 })
        .lean();
      const candIds = enrollments.map((e) => e.candidate_id);
      const cands = await CandidateModel.find({ _id: { $in: candIds } }).lean();
      const candMap = new Map(cands.map((c) => [c._id, c]));

      return enrollments.map((cc) => {
        const c = candMap.get(cc.candidate_id);
        return {
          campaign_candidate_id: cc._id,
          candidate_id: cc.candidate_id,
          candidate_number: c?.candidate_number ?? '',
          full_name: c?.full_name ?? 'Candidate',
          email: c?.email_lower ?? '',
          years_of_experience: c?.years_of_experience ?? 0,
          external_candidate_id: c?.external_candidate_id ?? null,
          assigned_assessment_type: cc.assigned_assessment_type,
          assigned_question_ids: cc.assigned_question_ids ?? [],
          status: cc.status,
          invite_url: cc.invite_token_preview ? `/assess/${cc.invite_token_preview}` : '',
          expires_at: cc.expires_at,
          invite_sent_at: cc.invite_sent_at,
        };
      });
    });

    return reply.send({
      success: true,
      data: { candidates: roster },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id/candidates/bulk-assign', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);
    const parsed = BulkAssignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid bulk assign payload.');
    }

    const updatedCount = await TenantContext.run(claims.org_id, async () => {
      const filter: Record<string, unknown> = { campaign_id: id };
      if (parsed.data.campaign_candidate_ids?.length) {
        filter._id = { $in: parsed.data.campaign_candidate_ids };
      }
      const res = await CampaignCandidateModel.updateMany(filter, {
        $set: { assigned_assessment_type: parsed.data.assigned_assessment_type },
      });
      return res.modifiedCount;
    });

    return reply.send({
      success: true,
      data: { updated_count: updatedCount },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id/candidates/:ccId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, ccId } = request.params as { id: string; ccId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = UpdateRosterTypeSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid candidate update payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const doc = await CampaignCandidateModel.findOneAndUpdate(
        { _id: ccId, campaign_id: id },
        { $set: { assigned_assessment_type: parsed.data.assigned_assessment_type } },
        { new: true }
      ).lean();
      if (!doc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate enrollment not found.');
      return doc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  // Remove candidate before assessment starts
  app.delete('/api/v1/campaigns/:id/candidates/:ccId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, ccId } = request.params as { id: string; ccId: string };

    await TenantContext.run(claims.org_id, async () => {
      const doc = await CampaignCandidateModel.findOne({ _id: ccId, campaign_id: id }).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate enrollment not found.');
      }
      const session = await AssessmentSessionModel.findOne({ campaign_candidate_id: ccId }).lean();
      if (session && session.status !== 'NOT_STARTED') {
        throw new AppError(
          409,
          ErrorCodes.VALIDATION_ERROR,
          'Cannot remove candidate after their assessment session has started.'
        );
      }
      await CampaignCandidateModel.deleteOne({ _id: ccId });
    });

    return reply.send({
      success: true,
      data: { removed: true },
      meta: { request_id: request.id },
    });
  });

  // Schedule assessments & dispatch invitations (individual or bulk)
  app.post('/api/v1/campaigns/:id/schedule', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = ScheduleCampaignSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid schedule payload.');
    }

    const resData = await TenantContext.run(claims.org_id, async () => {
      const camp = await AssessmentCampaignModel.findById(id);
      if (!camp) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign not found.');

      const startAt = parsed.data.scheduled_start_at
        ? new Date(parsed.data.scheduled_start_at)
        : new Date();
      const expiresAt = new Date(parsed.data.expires_at);

      camp.scheduled_start_at = startAt;
      camp.scheduled_end_at = expiresAt;
      camp.timezone = parsed.data.timezone;
      if (parsed.data.candidate_instructions !== undefined) {
        camp.candidate_instructions = parsed.data.candidate_instructions;
      }
      camp.status = startAt.getTime() <= Date.now() + 60000 ? 'ACTIVE' : 'SCHEDULED';
      await camp.save();

      const targetFilter: Record<string, unknown> = { campaign_id: id };
      if (parsed.data.campaign_candidate_ids?.length) {
        targetFilter._id = { $in: parsed.data.campaign_candidate_ids };
      }

      const targets = await CampaignCandidateModel.find(targetFilter);
      if (targets.length === 0) {
        throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Add at least one candidate before scheduling.');
      }

      const assessment = await AssessmentModel.findOne({ campaign_id: id }).lean();
      if (assessment) {
        const needsCoding =
          assessment.assessment_type !== 'PSYCHOMETRIC' ||
          targets.some((t) => t.assigned_assessment_type !== 'PSYCHOMETRIC');
        if (needsCoding) {
          const approvedCount = await QuestionModel.countDocuments({
            assessment_id: assessment._id,
            category: 'CODING',
            status: 'APPROVED',
          });
          if (approvedCount === 0 && llm && codeRunner) {
            await generateAndValidateAssessmentQuestions({
              campaignId: id,
              questionCount: assessment.coding_config?.question_count ?? 2,
              variantCountPerSlot: assessment.coding_config?.variant_count_per_slot ?? 2,
              difficulty: (assessment.configuration?.difficulty as any) ?? 'MEDIUM',
              allowedLanguages:
                (assessment.configuration?.allowed_languages as any) ?? ['typescript', 'python'],
              llm,
              codeRunner,
              allowLocalWebhooks: config.allowLocalWebhooks,
            });
          }
        }
        await syncCandidateVariantAssignments(id, assessment._id);
      }

      await CampaignCandidateModel.updateMany(targetFilter, {
        $set: { expires_at: expiresAt },
      });

      const job = await jobs.enqueue(
        'CANDIDATE_INVITATIONS',
        id,
        {
          campaign_id: id,
          campaign_candidate_ids: targets.map((t) => t._id),
          suppress_email: parsed.data.suppress_email,
        },
        { syncWait: true }
      );

      await emitWebhookEvent(
        'assessment.scheduled',
        id,
        {
          campaign_id: id,
          scheduled_count: targets.length,
          scheduled_start_at: startAt.toISOString(),
          expires_at: expiresAt.toISOString(),
          timezone: parsed.data.timezone,
        },
        config.allowLocalWebhooks
      );

      const updatedRoster = await CampaignCandidateModel.find({
        _id: { $in: targets.map((t) => t._id) },
      }).lean();
      const cands = await CandidateModel.find({
        _id: { $in: updatedRoster.map((r) => r.candidate_id) },
      }).lean();
      const candMap = new Map(cands.map((c) => [c._id, c]));

      return {
        job_id: job.job_id,
        campaign_status: camp.status,
        email_delivery: (job.result as any)?.email_delivery ?? {
          sent: 0,
          failed: 0,
          errors: [],
        },
        invitations: updatedRoster.map((r) => {
          const c = candMap.get(r.candidate_id);
          return {
            campaign_candidate_id: r._id,
            candidate_number: c?.candidate_number ?? '',
            full_name: c?.full_name ?? '',
            email: c?.email_lower ?? '',
            assigned_assessment_type: r.assigned_assessment_type,
            status: r.status,
            invite_url: r.invite_token_preview ? `/assess/${r.invite_token_preview}` : '',
            expires_at: r.expires_at,
          };
        }),
      };
    });

    return reply.send({
      success: true,
      data: resData,
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns/:id/candidates/:ccId/remind', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, ccId } = request.params as { id: string; ccId: string };

    const result = await TenantContext.run(claims.org_id, async () => {
      const [cc, camp, org] = await Promise.all([
        CampaignCandidateModel.findOne({ _id: ccId, campaign_id: id }),
        AssessmentCampaignModel.findById(id).lean(),
        OrganisationModel.findById(claims.org_id).lean(),
      ]);
      if (!cc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate enrollment not found.');
      const cand = await CandidateModel.findById(cc.candidate_id).lean();
      if (!cand) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate not found.');

      const rawToken = cc.invite_token_preview || generateInviteToken();
      if (!cc.invite_token_preview) {
        cc.invite_token_hash = sha256Hex(rawToken);
        cc.invite_token_preview = rawToken;
      }

      const baseCandidateUrl = process.env.CANDIDATE_APP_URL ?? 'http://localhost:3002';
      const mailRes = await notifications.sendInvitationEmail({
        to: cand.email_lower,
        candidateName: cand.full_name,
        campaignTitle: camp?.title ?? 'Assessment Reminder',
        organisationName: org?.name ?? 'WelHire Test Labs',
        inviteUrl: `${baseCandidateUrl}/assess/${rawToken}`,
        expiresAt: new Date(cc.expires_at),
      });

      cc.reminder_sent_at = new Date();
      await cc.save();
      return {
        reminded: true,
        reminder_sent_at: cc.reminder_sent_at,
        email_delivered: mailRes.delivered,
        ...(mailRes.error ? { email_error: mailRes.error } : {}),
      };
    });

    return reply.send({
      success: true,
      data: result,
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns/:id/candidates/:ccId/cancel', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, ccId } = request.params as { id: string; ccId: string };

    const updated = await TenantContext.run(claims.org_id, async () => {
      const cc = await CampaignCandidateModel.findOneAndUpdate(
        { _id: ccId, campaign_id: id },
        { $set: { status: 'CANCELLED', cancelled_at: new Date() } },
        { new: true }
      ).lean();
      if (!cc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Candidate enrollment not found.');

      await emitWebhookEvent(
        'assessment.cancelled',
        ccId,
        { campaign_id: id, campaign_candidate_id: ccId, status: 'CANCELLED' },
        config.allowLocalWebhooks
      );
      return cc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });
}
