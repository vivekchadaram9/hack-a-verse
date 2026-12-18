import { FastifyInstance } from 'fastify';
import { AppConfig } from '../../config/env';
import {
  AssessmentReportModel,
  CampaignCandidateModel,
  ProctoringEventModel,
} from '../../db/models';
import { seedDemoAssessmentData } from '../../db/seed';
import { TenantContext } from '../../db/tenantContext';
import { sha256Hex } from '../../shared/crypto';
import { INotificationService } from '../notifications/notificationService';

export async function registerDevRoutes(
  app: FastifyInstance,
  config: AppConfig,
  notifications: INotificationService
): Promise<void> {
  if (!config.enableDevDemoRoutes) {
    return;
  }

  app.post('/api/v1/dev/seed', async (request, reply) => {
    const seeded = await seedDemoAssessmentData();
    return reply.send({
      success: true,
      data: seeded,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/dev/outbox', async (request, reply) => {
    return reply.send({
      success: true,
      data: { messages: notifications.getDevOutbox() },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/dev/reports/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const cc = await CampaignCandidateModel.findOne(
      { invite_token_hash: sha256Hex(token) },
      null,
      { bypassTenantScope: true }
    ).lean();

    if (!cc) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Invite token not found' },
        meta: { request_id: request.id },
      });
    }

    const reportData = await TenantContext.run(cc.organisation_id, async () => {
      const report = await AssessmentReportModel.findOne({
        campaign_candidate_id: cc._id,
      }).lean();
      if (!report) return null;
      const events = await ProctoringEventModel.find({ session_id: report.session_id })
        .sort({ occurred_at: 1 })
        .lean();
      return { report, proctoring_events: events };
    });

    return reply.send({
      success: true,
      data: reportData,
      meta: { request_id: request.id },
    });
  });
}
