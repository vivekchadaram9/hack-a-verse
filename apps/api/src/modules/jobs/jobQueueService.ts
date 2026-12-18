import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { ErrorCodes } from '@signalbench/contracts';
import { BackgroundJobModel } from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import { logger } from '../../shared/logger';
import { AppConfig } from '../../config/env';
import { requireRecruiterAuth } from '../auth/authGuard';
import { AppError } from '../../shared/errors';

export type BackgroundJobType =
  | 'JD_EXTRACTION'
  | 'QUESTION_GENERATION'
  | 'TEST_CASE_VALIDATION'
  | 'CANDIDATE_INVITATIONS'
  | 'REPORT_GENERATION'
  | 'WEBHOOK_DELIVERY';

export type JobHandler = (payload: Record<string, unknown>, jobId: string) => Promise<unknown>;

export class JobQueueService {
  private readonly handlers = new Map<BackgroundJobType, JobHandler>();

  registerHandler(type: BackgroundJobType, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  async enqueue(
    type: BackgroundJobType,
    resourceId: string,
    payload: Record<string, unknown> = {},
    options: { maxAttempts?: number; syncWait?: boolean } = {}
  ): Promise<{ job_id: string; status: string; result?: unknown }> {
    const orgId = TenantContext.requireOrgId();
    const jobId = `job_${crypto.randomUUID().replace(/-/g, '')}`;
    const maxAttempts = options.maxAttempts ?? 3;

    await BackgroundJobModel.create({
      _id: jobId,
      organisation_id: orgId,
      job_type: type,
      resource_id: resourceId,
      status: 'QUEUED',
      attempt: 0,
      max_attempts: maxAttempts,
      payload,
    });

    const execute = async () => {
      await TenantContext.run(orgId, async () => {
        const handler = this.handlers.get(type);
        if (!handler) {
          await BackgroundJobModel.updateOne(
            { _id: jobId },
            {
              $set: {
                status: 'FAILED',
                error_message: `No handler registered for ${type}`,
                completed_at: new Date(),
              },
            }
          );
          return;
        }

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          try {
            await BackgroundJobModel.updateOne(
              { _id: jobId },
              {
                $set: {
                  status: 'PROCESSING',
                  attempt,
                  started_at: new Date(),
                  error_message: '',
                },
              }
            );
            const result = await handler(payload, jobId);
            await BackgroundJobModel.updateOne(
              { _id: jobId },
              {
                $set: {
                  status: 'COMPLETED',
                  result: result ?? {},
                  completed_at: new Date(),
                },
              }
            );
            return;
          } catch (err) {
            const message = err instanceof Error ? err.message : 'Unknown background job error';
            logger.warn({ jobId, type, attempt, message }, 'Background job attempt failed');
            if (attempt >= maxAttempts) {
              await BackgroundJobModel.updateOne(
                { _id: jobId },
                {
                  $set: {
                    status: 'FAILED',
                    error_message: message.slice(0, 500),
                    completed_at: new Date(),
                  },
                }
              );
              return;
            }
            const backoffMs = 250 * Math.pow(2, attempt - 1);
            await new Promise((resolve) => setTimeout(resolve, backoffMs));
          }
        }
      });
    };

    if (options.syncWait) {
      await execute();
      const doc = await BackgroundJobModel.findById(jobId).lean();
      return {
        job_id: jobId,
        status: doc?.status ?? 'COMPLETED',
        result: doc?.result,
      };
    }

    setImmediate(() => {
      void execute();
    });

    return { job_id: jobId, status: 'QUEUED' };
  }
}

export async function registerJobRoutes(
  app: FastifyInstance,
  config: AppConfig
): Promise<void> {
  app.get('/api/v1/jobs', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { resource_id, job_type } = request.query as {
      resource_id?: string;
      job_type?: string;
    };

    const jobs = await TenantContext.run(claims.org_id, async () => {
      const filter: Record<string, unknown> = {};
      if (resource_id) filter.resource_id = resource_id;
      if (job_type) filter.job_type = job_type;
      return BackgroundJobModel.find(filter).sort({ created_at: -1 }).limit(50).lean();
    });

    return reply.send({
      success: true,
      data: { jobs },
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/jobs/:jobId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { jobId } = request.params as { jobId: string };

    const job = await TenantContext.run(claims.org_id, async () => {
      const doc = await BackgroundJobModel.findById(jobId).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Background job not found.');
      }
      return doc;
    });

    return reply.send({
      success: true,
      data: job,
      meta: { request_id: request.id },
    });
  });
}
