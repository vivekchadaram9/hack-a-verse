import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErrorCodes } from '@signalbench/contracts';
import {
  AssessmentCampaignModel,
  AssessmentReportModel,
  AssessmentSessionModel,
  AuditLogModel,
  CampaignCandidateModel,
  CandidateModel,
  ProctoringEventModel,
  SessionRecordingModel,
  ThinkAloudTranscriptModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { verifyRecruiterJwt } from '../../shared/crypto';
import { requireRecruiterAuth } from '../auth/authGuard';
import { AppError } from '../../shared/errors';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { AppConfig } from '../../config/env';
import { recordingStorage } from '../storage/recordingStorage';

const UpdateReportSchema = z
  .object({
    reviewer_notes: z.string().max(4000).optional(),
    shortlist_status: z.enum(['UNREVIEWED', 'SHORTLISTED', 'HOLD', 'REJECTED']).optional(),
  })
  .strict();

const ReviewProctoringEventSchema = z
  .object({
    reviewer_resolution: z.enum(['PENDING', 'DISMISSED', 'NOTED', 'ESCALATED']),
  })
  .strict();

export async function registerReportRoutes(
  app: FastifyInstance,
  config: AppConfig
): Promise<void> {
  async function requireRecruiter(authHeader?: string) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Missing recruiter authorization token.');
    }
    try {
      return await verifyRecruiterJwt(config.jwtSecret, authHeader.slice(7).trim());
    } catch {
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Invalid recruiter token.');
    }
  }

  app.get('/api/v1/reports', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { search, assessment_type, campaign_id } = request.query as {
      search?: string;
      assessment_type?: string;
      campaign_id?: string;
    };

    const items = await TenantContext.run(claims.org_id, async () => {
      const [reports, enrollments, candidates, campaigns] = await Promise.all([
        AssessmentReportModel.find({}).sort({ generated_at: -1 }).lean(),
        CampaignCandidateModel.find(campaign_id ? { campaign_id } : {}).lean(),
        CandidateModel.find({}).lean(),
        AssessmentCampaignModel.find({}).lean(),
      ]);

      const ccMap = new Map(enrollments.map((e) => [e._id, e]));
      const candMap = new Map(candidates.map((c) => [c._id, c]));
      const campMap = new Map(campaigns.map((c) => [c._id, c]));

      let list = reports
        .map((r) => {
          const cc = ccMap.get(r.campaign_candidate_id);
          if (!cc) return null;
          const cand = candMap.get(cc.candidate_id);
          const camp = campMap.get(cc.campaign_id);
          return {
            report_id: r._id,
            campaign_candidate_id: r.campaign_candidate_id,
            campaign_id: cc.campaign_id,
            campaign_title: camp?.title ?? 'Campaign',
            job_title: camp?.job_title || camp?.title || '',
            candidate_number: cand?.candidate_number ?? '',
            full_name: cand?.full_name ?? 'Candidate',
            email: cand?.email_lower ?? '',
            years_of_experience: cand?.years_of_experience ?? 0,
            assigned_assessment_type: cc.assigned_assessment_type,
            coding_score_pct: r.coding_score_pct,
            psychometric_items_answered: (r.psychometric_profile as any)?.items_answered ?? null,
            psychometric_items_total: (r.psychometric_profile as any)?.items_total ?? null,
            integrity_signal: (r.proctoring_summary as any)?.integrity_signal ?? 'CLEAN',
            shortlist_status: r.shortlist_status,
            generated_at: r.generated_at,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (assessment_type && assessment_type !== 'ALL') {
        list = list.filter((i) => i.assigned_assessment_type === assessment_type);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (i) =>
            i.full_name.toLowerCase().includes(q) ||
            i.email.toLowerCase().includes(q) ||
            i.job_title.toLowerCase().includes(q) ||
            i.campaign_title.toLowerCase().includes(q)
        );
      }
      return list;
    });

    return reply.send({
      success: true,
      data: { reports: items },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/reports', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { id } = request.params as { id: string };

    const items = await TenantContext.run(claims.org_id, async () => {
      const enrollments = await CampaignCandidateModel.find({ campaign_id: id }).lean();
      const ccIds = enrollments.map((e) => e._id);
      const [reports, candidates] = await Promise.all([
        AssessmentReportModel.find({ campaign_candidate_id: { $in: ccIds } })
          .sort({ generated_at: -1 })
          .lean(),
        CandidateModel.find({ _id: { $in: enrollments.map((e) => e.candidate_id) } }).lean(),
      ]);
      const ccMap = new Map(enrollments.map((e) => [e._id, e]));
      const candMap = new Map(candidates.map((c) => [c._id, c]));

      return reports.map((r) => {
        const cc = ccMap.get(r.campaign_candidate_id);
        const cand = cc ? candMap.get(cc.candidate_id) : undefined;
        return {
          ...r,
          candidate_number: cand?.candidate_number ?? '',
          full_name: cand?.full_name ?? 'Candidate',
          email: cand?.email_lower ?? '',
          years_of_experience: cand?.years_of_experience ?? 0,
          assigned_assessment_type: cc?.assigned_assessment_type ?? 'COMBINED',
        };
      });
    });

    return reply.send({
      success: true,
      data: { reports: items },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/reports/:ccId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { ccId } = request.params as { ccId: string };

    const detail = await TenantContext.run(claims.org_id, async () => {
      const doc = await AssessmentReportModel.findOne({ campaign_candidate_id: ccId }).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment report not found.');
      }
      const cc = await CampaignCandidateModel.findById(ccId).lean();
      const [cand, camp, session, recDocs, transcriptDocs] = await Promise.all([
        cc ? CandidateModel.findById(cc.candidate_id).lean() : null,
        cc ? AssessmentCampaignModel.findById(cc.campaign_id).lean() : null,
        AssessmentSessionModel.findById(doc.session_id).lean(),
        SessionRecordingModel.find({ session_id: doc.session_id }).lean(),
        ThinkAloudTranscriptModel.find({ session_id: doc.session_id })
          .sort({ recorded_at: 1 })
          .lean(),
      ]);
      const campaignId = camp?._id ?? cc?.campaign_id ?? '';
      return {
        ...doc,
        think_aloud_analysis:
          (doc.coding_breakdown as any)?.think_aloud_analysis ??
          (transcriptDocs.length > 0
            ? {
                total_segments: transcriptDocs.length,
                total_words: transcriptDocs.map((t) => t.text).join(' ').trim().split(/\s+/).filter(Boolean).length,
                estimated_wpm: 0,
                technical_reasoning_concepts: [],
                communication_summary: `${transcriptDocs.length} live spoken segments recorded.`,
                transcript_excerpt: transcriptDocs.slice(0, 30).map((t) => ({
                  question_id: t.question_id ?? null,
                  text: t.text,
                  recorded_at: new Date(t.recorded_at).toISOString(),
                })),
              }
            : null),
        recordings: recDocs.map((r) => ({
          recording_id: r._id,
          stream_type: r.stream_type,
          mime_type: r.mime_type,
          storage_provider: r.storage_provider,
          blob_path: r.blob_path,
          size_bytes: r.size_bytes,
          duration_seconds: r.duration_seconds,
          download_url: campaignId ? `/api/v1/campaigns/${campaignId}/recordings/${r._id}` : '',
          recorded_at: new Date(r.updated_at ?? r.created_at).toISOString(),
        })),
        candidate: cand
          ? {
              candidate_number: cand.candidate_number,
              full_name: cand.full_name,
              email: cand.email_lower,
              years_of_experience: cand.years_of_experience,
            }
          : null,
        campaign: camp
          ? {
              campaign_id: camp._id,
              title: camp.title,
              job_title: camp.job_title || camp.title,
            }
          : null,
        assigned_assessment_type: cc?.assigned_assessment_type ?? 'COMBINED',
        submitted_at: session?.submitted_at ?? doc.generated_at,
      };
    });

    return reply.send({
      success: true,
      data: detail,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/reports/:ccId', async (request, reply) => {
    const claims = await requireRecruiter(request.headers.authorization);
    const { ccId } = request.params as { id: string; ccId: string };

    const report = await TenantContext.run(claims.org_id, async () => {
      const doc = await AssessmentReportModel.findOne({ campaign_candidate_id: ccId }).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment report not found.');
      }
      return doc;
    });

    return reply.send({
      success: true,
      data: report,
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id/reports/:ccId', async (request, reply) => {
    const claims = await requireRecruiter(request.headers.authorization);
    const { ccId } = request.params as { id: string; ccId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = UpdateReportSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid report update payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const doc = await AssessmentReportModel.findOneAndUpdate(
        { campaign_candidate_id: ccId },
        { $set: parsed.data },
        { new: true }
      ).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment report not found.');
      }
      await AuditLogModel.create({
        actor_type: claims.role,
        actor_id: claims.sub,
        action: 'REPORT_REVIEW_UPDATED',
        resource_type: 'assessment_report',
        resource_id: doc._id,
        metadata: parsed.data,
      });
      return doc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/proctoring/:ccId', async (request, reply) => {
    const claims = await requireRecruiter(request.headers.authorization);
    const { ccId } = request.params as { id: string; ccId: string };

    const events = await TenantContext.run(claims.org_id, async () => {
      const session = await AssessmentSessionModel.findOne({
        campaign_candidate_id: ccId,
      }).lean();
      if (!session) {
        return [];
      }
      return ProctoringEventModel.find({ session_id: session._id })
        .sort({ occurred_at: 1 })
        .lean();
    });

    return reply.send({
      success: true,
      data: { events },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id/proctoring/events/:eventId', async (request, reply) => {
    const claims = await requireRecruiter(request.headers.authorization);
    const { eventId } = request.params as { id: string; eventId: string };
    assertNoUnsafeKeys(request.body);
    const parsed = ReviewProctoringEventSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid proctoring review payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const doc = await ProctoringEventModel.findByIdAndUpdate(
        eventId,
        {
          $set: {
            reviewed: true,
            reviewer_resolution: parsed.data.reviewer_resolution,
          },
        },
        { new: true }
      ).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Proctoring event not found.');
      }
      return doc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  // Stream / download a candidate's recorded screen+mic or camera+mic media file
  app.get('/api/v1/campaigns/:id/recordings/:recId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { recId } = request.params as { id: string; recId: string };

    const rec = await TenantContext.run(claims.org_id, async () =>
      SessionRecordingModel.findById(recId).lean()
    );
    if (!rec) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Recording artifact not found.');
    }

    const buffer = await recordingStorage.readRecording(rec.blob_path, rec.duration_seconds);
    if (!buffer) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Recording media file unavailable on storage.');
    }

    const total = buffer.length;
    const contentType = rec.mime_type || 'video/webm';
    const rangeHeader = request.headers.range;

    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Type', contentType);
    reply.header('Content-Disposition', `inline; filename="${rec.stream_type.toLowerCase()}.webm"`);

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
          const slice = buffer.subarray(start, end + 1);
          reply.code(206);
          reply.header('Content-Range', `bytes ${start}-${end}/${total}`);
          reply.header('Content-Length', String(slice.length));
          return reply.send(slice);
        }
        return reply.code(416).header('Content-Range', `bytes */${total}`).send();
      }
    }

    reply.header('Content-Length', String(total));
    return reply.send(buffer);
  });
}
