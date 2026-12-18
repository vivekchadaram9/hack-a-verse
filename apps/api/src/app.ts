import Fastify, { FastifyBaseLogger, FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import { ErrorCodes } from '@signalbench/contracts';
import { AppConfig, loadConfig } from './config/env';
import { isAppError } from './shared/errors';
import { createKVStore, IKVStore } from './shared/kvStore';
import { logger } from './shared/logger';
import { HybridLLMProvider, ILLMProvider } from './modules/ai/llmProvider';
import { registerAssessmentRoutes } from './modules/assessments/questionEngineService';
import { registerAuthRoutes } from './modules/auth/authRoutes';
import { registerCampaignRoutes } from './modules/campaigns/campaignRoutes';
import { registerCandidateRoutes } from './modules/candidate/candidateRoutes';
import { registerRecruiterCandidateRoutes } from './modules/candidates/recruiterCandidateRoutes';
import { registerDevRoutes } from './modules/dev/devRoutes';
import { createCodeRunner, ICodeRunner } from './modules/execution/sandboxRunner';
import { registerHealthRoutes } from './modules/health/healthRoutes';
import { registerIntegrationRoutes } from './modules/integrations/integrationRoutes';
import { JobQueueService, registerJobRoutes } from './modules/jobs/jobQueueService';
import {
  INotificationService,
  NotificationService,
} from './modules/notifications/notificationService';
import { registerReportRoutes } from './modules/reporting/reportRoutes';
import { registerSkillCatalogRoutes } from './db/predefinedSkills';

export interface BuildAppOptions {
  config?: AppConfig;
  kv?: IKVStore;
  codeRunner?: ICodeRunner;
  notifications?: INotificationService;
  llm?: ILLMProvider;
}

export interface SignalBenchApp {
  app: FastifyInstance;
  config: AppConfig;
  kv: IKVStore;
  codeRunner: ICodeRunner;
  notifications: INotificationService;
  jobs: JobQueueService;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<SignalBenchApp> {
  const config = options.config ?? loadConfig();
  const kv = options.kv ?? createKVStore(config.redisUrl);
  const codeRunner = options.codeRunner ?? (await createCodeRunner(config.sandboxMode));
  const notifications = options.notifications ?? new NotificationService(config);
  const llm = options.llm ?? new HybridLLMProvider();
  const jobs = new JobQueueService();

  const app: FastifyInstance = Fastify({
    loggerInstance: logger as unknown as FastifyBaseLogger,
    bodyLimit: 1048576, // 1 MB max JSON body size
  });

  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024, // Supports JD, spreadsheet & WebM recording chunk uploads
      files: 1,
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  });

  await app.register(cors, {
    origin: config.corsOrigins,
    credentials: true,
    exposedHeaders: ['X-Server-Time'],
  });

  app.setErrorHandler((error, request, reply) => {
    if (isAppError(error)) {
      return reply.status(error.statusCode).send({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
        meta: { request_id: request.id },
      });
    }

    if ((error as any).validation) {
      return reply.status(422).send({
        success: false,
        error: {
          code: ErrorCodes.VALIDATION_ERROR,
          message: 'Request validation failed',
        },
        meta: { request_id: request.id },
      });
    }

    const errMsg = error instanceof Error ? error.message : String(error);
    request.log.error({ err: errMsg }, 'Unhandled server error');
    return reply.status(500).send({
      success: false,
      error: {
        code: ErrorCodes.INTERNAL_ERROR,
        message: 'An unexpected internal error occurred.',
      },
      meta: { request_id: request.id },
    });
  });

  await registerHealthRoutes(app, codeRunner);
  await registerAuthRoutes(app, config, kv, notifications);
  await registerSkillCatalogRoutes(app, config);
  await registerJobRoutes(app, config);
  await registerCampaignRoutes(app, { config, llm, jobs });
  await registerAssessmentRoutes(app, { config, llm, codeRunner, jobs });
  await registerRecruiterCandidateRoutes(app, { config, notifications, jobs, llm, codeRunner });
  await registerCandidateRoutes(app, { config, kv, codeRunner, notifications });
  await registerReportRoutes(app, config);
  await registerIntegrationRoutes(app, { config, llm, codeRunner, jobs });
  await registerDevRoutes(app, config, notifications);

  app.addHook('onClose', async () => {
    await kv.close();
  });

  return { app, config, kv, codeRunner, notifications, jobs };
}
