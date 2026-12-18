import crypto from 'node:crypto';
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AllowedLanguage,
  CandidateCodingQuestionDTO,
  CandidateCompletionReceiptDTO,
  CandidateDraftStateDTO,
  CandidateInvitationSummaryDTO,
  CandidateSessionStartDTO,
  CandidateSubmissionSummaryDTO,
  CodingDraftSchema,
  CodingRunSampleSchema,
  CodingSubmitSchema,
  ErrorCodes,
  FinalSubmitSchema,
  normalizeLanguageCode,
  OtpRequestSchema,
  OtpVerifySchema,
  ProctoringEventBatchSchema,
  PsychometricResponseBatchSchema,
  ReadinessSubmitSchema,
  ThinkAloudBatchSchema,
} from '@signalbench/contracts';
import { getPublicPsychometricItems } from '@signalbench/psychometric-engine';
import { AppConfig } from '../../config/env';
import {
  AssessmentCampaignModel,
  AssessmentModel,
  AssessmentSessionModel,
  AuditLogModel,
  CampaignCandidateModel,
  CandidateModel,
  CodeExecutionModel,
  CodingSubmissionModel,
  IdempotencyKeyModel,
  OrganisationModel,
  ProctoringEventModel,
  PsychometricResponseModel,
  QuestionModel,
  SessionRecordingModel,
  ThinkAloudTranscriptModel,
} from '../../db/models';
import { TenantContext } from '../../db/tenantContext';
import {
  generateOtpCode,
  hmacSha256Hex,
  maskEmail,
  sha256Hex,
  signCandidateJwt,
  timingSafeHexEqual,
  verifyCandidateJwt,
} from '../../shared/crypto';
import { AppError } from '../../shared/errors';
import { IKVStore } from '../../shared/kvStore';
import { assertNoUnsafeKeys } from '../../shared/sanitize';
import { ICodeRunner } from '../execution/sandboxRunner';
import { INotificationService } from '../notifications/notificationService';
import { generateAssessmentReportForSession } from '../reporting/reportService';
import { syncCandidateVariantAssignments } from '../assessments/questionEngineService';
import { recordingStorage, RecordingStreamType } from '../storage/recordingStorage';
import { emitWebhookEvent } from '../webhooks/webhookService';

const DEADLINE_GRACE_MS = 15_000;

interface CandidateRouteDeps {
  config: AppConfig;
  kv: IKVStore;
  codeRunner: ICodeRunner;
  notifications: INotificationService;
}

interface AuthenticatedCandidateContext {
  orgId: string;
  campaignCandidateId: string;
  sessionId: string;
  jti: string;
}

function envelope<T>(requestId: string, data: T) {
  return {
    success: true as const,
    data,
    meta: {
      request_id: requestId,
      server_time: new Date().toISOString(),
    },
  };
}

function validateZod<T>(schema: { safeParse: (v: unknown) => any }, body: unknown): T {
  assertNoUnsafeKeys(body);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid request payload', [
      { issues: parsed.error.issues },
    ]);
  }
  return parsed.data as T;
}

async function resolveValidInvitation(rawToken: string) {
  const tokenHash = sha256Hex(rawToken);
  const cc = await CampaignCandidateModel.findOne(
    { invite_token_hash: tokenHash },
    null,
    { bypassTenantScope: true }
  ).lean();

  if (!cc) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment invitation was not found.');
  }
  if (cc.status === 'REVOKED') {
    throw new AppError(410, ErrorCodes.INVITE_REVOKED, 'This assessment invitation has been revoked.');
  }
  if (cc.status === 'SUBMITTED' || cc.status === 'REPORT_READY') {
    throw new AppError(
      409,
      ErrorCodes.INVITE_ALREADY_SUBMITTED,
      'This assessment has already been completed and submitted.'
    );
  }
  if (cc.status === 'EXPIRED' || new Date(cc.expires_at).getTime() <= Date.now()) {
    throw new AppError(410, ErrorCodes.INVITE_EXPIRED, 'This assessment invitation has expired.');
  }

  return { cc, tokenHash };
}

function projectQuestionForCandidate(q: any): CandidateCodingQuestionDTO {
  const publicCases = (q.test_cases ?? [])
    .filter((tc: any) => tc.is_hidden === false)
    .sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0))
    .map((tc: any) => ({
      test_case_id: tc.test_case_id,
      input_data: tc.input_data,
      expected_output: tc.expected_output,
      explanation: tc.explanation || undefined,
      display_order: tc.display_order ?? 0,
    }));

  const hiddenCount = (q.test_cases ?? []).filter((tc: any) => tc.is_hidden !== false).length;

  return {
    question_id: q._id,
    title: q.title,
    prompt_markdown: q.prompt_markdown,
    difficulty: q.difficulty,
    max_score: q.max_score ?? 50,
    display_order: q.display_order ?? 1,
    // Do not expose algorithmic pattern/topic tags (e.g. "Sliding Window", "Hash Map") to candidates.
    skill_tags: [],
    constraints: q.constraints ?? [],
    input_format: q.input_format || undefined,
    output_format: q.output_format || undefined,
    variants: (q.variants ?? []).map((v: any) => ({
      variant_id: v.variant_id,
      language: v.language,
      starter_code: v.starter_code,
      time_limit_ms: v.time_limit_ms ?? 2000,
      memory_limit_kb: v.memory_limit_kb ?? 262144,
    })),
    sample_test_cases: publicCases,
    hidden_test_case_count: hiddenCount,
  };
}

export async function registerCandidateRoutes(
  app: FastifyInstance,
  deps: CandidateRouteDeps
): Promise<void> {
  const { config, kv, codeRunner, notifications } = deps;

  async function authenticateCandidate(
    request: FastifyRequest,
    allowIdempotentSubmittedReplay = false
  ): Promise<AuthenticatedCandidateContext> {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Missing candidate session bearer token.');
    }
    const token = authHeader.slice(7).trim();
    let claims;
    try {
      claims = await verifyCandidateJwt(config.jwtSecret, token);
    } catch {
      throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Invalid or expired candidate session token.');
    }

    const session = await TenantContext.run(claims.org_id, async () => {
      return AssessmentSessionModel.findById(claims.session_id).lean();
    });

    if (!session || session.campaign_candidate_id !== claims.sub) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'Candidate session ownership check failed.');
    }

    if (session.active_jti !== claims.jti) {
      const canReplaySubmitted =
        allowIdempotentSubmittedReplay &&
        !session.active_jti &&
        (session.status === 'SUBMITTED' || session.status === 'TIMED_OUT') &&
        Boolean(request.headers['idempotency-key']);
      if (!canReplaySubmitted) {
        throw new AppError(401, ErrorCodes.UNAUTHORIZED, 'Session token has been superseded or closed.');
      }
    }

    const cc = await TenantContext.run(claims.org_id, async () => {
      return CampaignCandidateModel.findById(claims.sub).lean();
    });
    if (!cc || cc.status === 'REVOKED') {
      throw new AppError(410, ErrorCodes.INVITE_REVOKED, 'Assessment access has been revoked.');
    }

    return {
      orgId: claims.org_id,
      campaignCandidateId: claims.sub,
      sessionId: claims.session_id,
      jti: claims.jti,
    };
  }

  async function buildSubmissionSummary(sub: any, question: any): Promise<CandidateSubmissionSummaryDTO> {
    const executions = await CodeExecutionModel.find({ submission_id: sub._id }).lean();
    const publicTestIds = new Set(
      (question?.test_cases ?? [])
        .filter((tc: any) => tc.is_hidden === false)
        .map((tc: any) => tc.test_case_id)
    );
    const hiddenCount = (question?.test_cases ?? []).filter(
      (tc: any) => tc.is_hidden !== false
    ).length;

    const sampleResults = executions
      .filter((ex) => publicTestIds.has(ex.test_case_id))
      .map((ex) => ({
        test_case_id: ex.test_case_id,
        verdict: ex.verdict,
        actual_output: ex.stdout ?? '',
        stderr: ex.stderr ?? '',
        execution_time_ms: ex.execution_time_ms ?? 0,
      }));

    return {
      submission_id: sub._id,
      question_id: sub.question_id,
      language: sub.language as AllowedLanguage,
      status: sub.status,
      passed_cases: sub.passed_cases ?? 0,
      total_cases: sub.total_cases ?? 0,
      hidden_case_count: hiddenCount,
      compile_error: sub.compile_error || undefined,
      runtime_error: sub.runtime_error || undefined,
      sample_results: sampleResults,
      submitted_at: new Date(sub.submitted_at).toISOString(),
    };
  }

  async function evaluateSubmissionWorker(orgId: string, submissionId: string): Promise<void> {
    await TenantContext.run(orgId, async () => {
      const sub = await CodingSubmissionModel.findById(submissionId);
      if (!sub) return;

      try {
        sub.status = 'RUNNING';
        await sub.save();

        const question = await QuestionModel.findById(sub.question_id).lean();
        if (!question) {
          sub.status = 'SYSTEM_ERROR';
          sub.runtime_error = 'Question definition unavailable';
          await sub.save();
          return;
        }

        const variant = (question.variants ?? []).find((v: any) => v.language === sub.language);
        const testCases = question.test_cases ?? [];

        const runResult = await codeRunner.execute({
          language: sub.language as AllowedLanguage,
          source_code: sub.source_code,
          driver_code: variant?.driver_code ?? '',
          test_cases: testCases.map((tc: any) => ({
            test_case_id: tc.test_case_id,
            input_data: tc.input_data,
            expected_output: tc.expected_output,
          })),
          time_limit_ms: variant?.time_limit_ms ?? 2000,
          memory_limit_kb: variant?.memory_limit_kb ?? 262144,
        });

        await CodeExecutionModel.deleteMany({ submission_id: sub._id });

        let passedCount = 0;
        let earnedWeight = 0;
        let totalWeight = 0;
        let firstRuntimeError = '';

        for (const tc of testCases) {
          totalWeight += tc.weight ?? 1;
        }

        const executionDocs = runResult.results.map((res) => {
          const tc = testCases.find((t: any) => t.test_case_id === res.test_case_id);
          const isHidden = tc ? tc.is_hidden !== false : true;
          if (res.verdict === 'PASSED') {
            passedCount += 1;
            earnedWeight += tc?.weight ?? 1;
          } else if (!firstRuntimeError && res.verdict !== 'WRONG_ANSWER') {
            // Never expose hidden test stderr details in top-level runtime_error
            firstRuntimeError = isHidden
              ? `Hidden test evaluation reported ${res.verdict}`
              : res.stderr;
          }

          return {
            organisation_id: orgId,
            submission_id: sub._id,
            test_case_id: res.test_case_id,
            is_hidden: isHidden,
            verdict: res.verdict,
            stdout: res.stdout,
            stderr: res.stderr,
            execution_time_ms: res.execution_time_ms,
            memory_used_kb: res.memory_used_kb,
          };
        });

        if (executionDocs.length > 0) {
          await CodeExecutionModel.insertMany(executionDocs);
        }

        const maxScore = question.max_score ?? 50;
        const awarded =
          totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * maxScore * 100) / 100 : 0;

        sub.status = 'COMPLETED';
        sub.passed_cases = passedCount;
        sub.total_cases = testCases.length;
        sub.score_awarded = awarded;
        sub.max_score = maxScore;
        sub.compile_error = runResult.compile_error ?? '';
        sub.runtime_error = firstRuntimeError;
        await sub.save();
      } catch (err) {
        sub.status = 'SYSTEM_ERROR';
        sub.runtime_error = 'Execution sandbox error';
        await sub.save();
        app.log.error({ err: (err as Error).message, submissionId }, 'Code evaluation worker failed');
      }
    });
  }

  // 1. Inspect invitation
  app.get('/api/v1/candidate/invitations/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const { cc } = await resolveValidInvitation(token);

    const summary = await TenantContext.run(cc.organisation_id, async () => {
      const [org, campaign, assessment, candidate] = await Promise.all([
        OrganisationModel.findById(cc.organisation_id).lean(),
        AssessmentCampaignModel.findById(cc.campaign_id).lean(),
        AssessmentModel.findOne({ campaign_id: cc.campaign_id }).lean(),
        CandidateModel.findById(cc.candidate_id).lean(),
      ]);

      if (!org || !campaign || !assessment || !candidate) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment configuration is unavailable.');
      }

      const codingCount =
        assessment.assessment_type === 'PSYCHOMETRIC'
          ? 0
          : await QuestionModel.countDocuments({
              assessment_id: assessment._id,
              category: 'CODING',
              status: 'APPROVED',
            });

      const psychCount =
        assessment.assessment_type === 'CODING' ? 0 : getPublicPsychometricItems().length;

      const dto: CandidateInvitationSummaryDTO = {
        campaign_title: campaign.title,
        organisation_name: org.name,
        candidate_display_name: candidate.full_name,
        masked_email: maskEmail(candidate.email_lower),
        assessment_type: assessment.assessment_type,
        configuration: assessment.configuration,
        coding_question_count: codingCount,
        psychometric_item_count: psychCount,
        expires_at: new Date(cc.expires_at).toISOString(),
        status: cc.status,
        support_email: org.support_email ?? 'support@welhire.local',
      };
      return dto;
    });

    return reply.send(envelope(request.id, summary));
  });

  // 2. Request 6-digit Email OTP
  app.post('/api/v1/candidate/otp/request', async (request, reply) => {
    const body = validateZod<{ invite_token: string; confirmed_email?: string }>(
      OtpRequestSchema,
      request.body
    );

    const { cc, tokenHash } = await resolveValidInvitation(body.invite_token);

    // Rate limit email confirmation / OTP generation
    const cooldownKey = `sb:otp:cooldown:${tokenHash}`;
    const cooldownTtl = await kv.ttl(cooldownKey);
    if (cooldownTtl > 0) {
      throw new AppError(
        429,
        ErrorCodes.RATE_LIMITED,
        `Please wait ${cooldownTtl} seconds before requesting another verification code.`,
        [{ retry_after_seconds: cooldownTtl }]
      );
    }

    const reqCountKey = `sb:otp:req:${tokenHash}`;
    const reqWindow = await kv.incrWithTtl(reqCountKey, 600);
    if (reqWindow.count > 3) {
      throw new AppError(
        429,
        ErrorCodes.RATE_LIMITED,
        'Maximum OTP requests exceeded. Please wait before trying again.',
        [{ retry_after_seconds: reqWindow.ttlSeconds }]
      );
    }

    const { candidate, campaign } = await TenantContext.run(cc.organisation_id, async () => {
      const [cand, camp] = await Promise.all([
        CandidateModel.findById(cc.candidate_id).lean(),
        AssessmentCampaignModel.findById(cc.campaign_id).lean(),
      ]);
      return { candidate: cand, campaign: camp };
    });

    if (!candidate || !campaign) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Invitation target not found.');
    }

    if (
      body.confirmed_email &&
      body.confirmed_email.trim().toLowerCase() !== candidate.email_lower
    ) {
      throw new AppError(
        403,
        ErrorCodes.EMAIL_MISMATCH,
        'The email address you entered does not match the invited candidate record.'
      );
    }

    const otpCode = generateOtpCode();
    const otpHash = hmacSha256Hex(config.otpHmacSecret, `${tokenHash}:${otpCode}`);
    await kv.set(`sb:otp:code:${tokenHash}`, otpHash, 600);
    await kv.set(cooldownKey, '1', 60);
    await kv.del(`sb:otp:fail:${tokenHash}`);

    const mailRes = await notifications.sendOtpEmail(
      candidate.email_lower,
      candidate.full_name,
      campaign.title,
      otpCode
    );

    return reply.status(202).send(
      envelope(request.id, {
        queued: true,
        masked_email: maskEmail(candidate.email_lower),
        expires_in_seconds: 600,
        resend_cooldown_seconds: 60,
        email_delivered: mailRes.delivered,
        delivery_status: mailRes.status,
        ...(mailRes.error ? { email_error: mailRes.error } : {}),
      })
    );
  });

  // 3. Verify 6-digit Email OTP -> issue scoped CandidateSession JWT
  app.post('/api/v1/candidate/otp/verify', async (request, reply) => {
    const body = validateZod<{ invite_token: string; otp_code: string }>(
      OtpVerifySchema,
      request.body
    );

    const { cc, tokenHash } = await resolveValidInvitation(body.invite_token);

    const lockKey = `sb:otp:lock:${tokenHash}`;
    const lockTtl = await kv.ttl(lockKey);
    if (lockTtl > 0) {
      throw new AppError(
        429,
        ErrorCodes.OTP_LOCKED,
        `Too many invalid OTP attempts. Locked for ${lockTtl} seconds.`,
        [{ retry_after_seconds: lockTtl }]
      );
    }

    const storedOtpHash = await kv.get(`sb:otp:code:${tokenHash}`);
    if (!storedOtpHash) {
      throw new AppError(
        401,
        ErrorCodes.OTP_EXPIRED,
        'Verification code has expired or was not requested. Please request a new code.'
      );
    }

    const submittedHash = hmacSha256Hex(config.otpHmacSecret, `${tokenHash}:${body.otp_code}`);
    if (!timingSafeHexEqual(storedOtpHash, submittedHash)) {
      const failRes = await kv.incrWithTtl(`sb:otp:fail:${tokenHash}`, 900);
      if (failRes.count >= 5) {
        await kv.set(lockKey, '1', 900);
        await kv.del(`sb:otp:code:${tokenHash}`);
        throw new AppError(
          429,
          ErrorCodes.OTP_LOCKED,
          'Maximum verification attempts exceeded. Locked for 15 minutes.',
          [{ retry_after_seconds: 900 }]
        );
      }
      throw new AppError(
        401,
        ErrorCodes.OTP_INVALID,
        `Invalid verification code. ${5 - failRes.count} attempts remaining.`,
        [{ attempts_remaining: 5 - failRes.count }]
      );
    }

    // Consume OTP on success
    await kv.del(`sb:otp:code:${tokenHash}`);
    await kv.del(`sb:otp:fail:${tokenHash}`);
    await kv.del(`sb:otp:cooldown:${tokenHash}`);

    const sessionResult = await TenantContext.run(cc.organisation_id, async () => {
      const assessment = await AssessmentModel.findOne({ campaign_id: cc.campaign_id }).lean();
      if (!assessment) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment configuration not found.');
      }

      if (cc.status === 'INVITED' || cc.status === 'PENDING') {
        await CampaignCandidateModel.updateOne(
          { _id: cc._id },
          { $set: { status: 'OTP_VERIFIED' } }
        );
      }

      let session = await AssessmentSessionModel.findOne({
        campaign_candidate_id: cc._id,
      });

      if (!session) {
        session = await AssessmentSessionModel.create({
          campaign_candidate_id: cc._id,
          assessment_id: assessment._id,
          status: 'NOT_STARTED',
          ip_address: request.ip,
          user_agent: String(request.headers['user-agent'] ?? '').slice(0, 300),
        });
      }

      if (session.status === 'SUBMITTED' || session.status === 'TIMED_OUT') {
        throw new AppError(
          409,
          ErrorCodes.INVITE_ALREADY_SUBMITTED,
          'This assessment has already been finalized.'
        );
      }

      const ttlSeconds = Math.max(
        3600,
        (assessment.configuration.coding_duration_minutes +
          assessment.configuration.psychometric_soft_minutes +
          60) *
          60
      );

      const { token, jti } = await signCandidateJwt(
        config.jwtSecret,
        {
          sub: cc._id,
          org_id: cc.organisation_id,
          session_id: session._id,
        },
        ttlSeconds
      );

      session.active_jti = jti;
      session.ip_address = request.ip;
      session.user_agent = String(request.headers['user-agent'] ?? '').slice(0, 300);
      await session.save();

      await AuditLogModel.create({
        actor_type: 'CANDIDATE',
        actor_id: cc._id,
        action: 'CANDIDATE_OTP_VERIFIED',
        resource_type: 'assessment_session',
        resource_id: session._id,
        ip_address: request.ip,
      });

      return {
        access_token: token,
        expires_in_seconds: ttlSeconds,
        session_id: session._id,
        session_status: session.status,
      };
    });

    return reply.send(envelope(request.id, sessionResult));
  });

  // 4. Submit consent & readiness checks
  app.post('/api/v1/candidate/sessions/readiness', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<any>(ReadinessSubmitSchema, request.body);

    const updated = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId);
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }
      if (session.status === 'SUBMITTED' || session.status === 'TIMED_OUT') {
        throw new AppError(409, ErrorCodes.INVITE_ALREADY_SUBMITTED, 'Session already submitted.');
      }

      const assessment = await AssessmentModel.findById(session.assessment_id).lean();
      if (!assessment) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment not found.');
      }

      const includesCoding =
        assessment.assessment_type === 'CODING' || assessment.assessment_type === 'COMBINED';

      if (includesCoding && (!body.readiness_checks.viewport_ok || !body.readiness_checks.browser_supported)) {
        throw new AppError(
          422,
          ErrorCodes.SESSION_NOT_READY,
          'A supported desktop browser (>= 1024px wide) is required to start the coding examination.'
        );
      }

      session.consent_accepted_at = session.consent_accepted_at ?? new Date();
      session.consent_scopes = body.consent_scopes ?? {
        data_processing: true,
        proctoring_monitoring: true,
        psychometric_disclosure: assessment.assessment_type !== 'CODING',
      };
      session.device_info = body.device_info;
      session.readiness_checks = body.readiness_checks;
      if (session.status === 'NOT_STARTED') {
        session.status = 'READY';
      }
      await session.save();

      await AuditLogModel.create({
        actor_type: 'CANDIDATE',
        actor_id: auth.campaignCandidateId,
        action: 'CANDIDATE_CONSENT_AND_READINESS',
        resource_type: 'assessment_session',
        resource_id: session._id,
        metadata: {
          camera: body.readiness_checks.camera_status,
          screen: body.readiness_checks.screen_share_status,
          network: body.readiness_checks.network_status,
        },
        ip_address: request.ip,
      });

      return {
        session_id: session._id,
        status: session.status,
        consent_accepted_at: session.consent_accepted_at.toISOString(),
      };
    });

    return reply.send(envelope(request.id, updated));
  });

  // 5. Start or resume assessment session
  app.post('/api/v1/candidate/sessions/start', async (request, reply) => {
    const auth = await authenticateCandidate(request);

    const payload = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId);
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }
      if (!session.consent_accepted_at) {
        throw new AppError(
          422,
          ErrorCodes.CONSENT_REQUIRED,
          'You must accept assessment instructions and complete readiness checks before starting.'
        );
      }
      if (session.status === 'SUBMITTED' || session.status === 'TIMED_OUT') {
        throw new AppError(409, ErrorCodes.INVITE_ALREADY_SUBMITTED, 'Session already finalized.');
      }

      const assessment = await AssessmentModel.findById(session.assessment_id).lean();
      if (!assessment) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment configuration not found.');
      }

      if (session.status === 'READY' || session.status === 'NOT_STARTED') {
        const now = new Date();
        session.started_at = now;
        const hasCoding =
          assessment.assessment_type === 'CODING' || assessment.assessment_type === 'COMBINED';
        if (hasCoding && assessment.configuration.coding_duration_minutes > 0) {
          session.coding_deadline_at = new Date(
            now.getTime() + assessment.configuration.coding_duration_minutes * 60_000
          );
        }
        session.status = 'IN_PROGRESS';
        await session.save();

        await CampaignCandidateModel.updateOne(
          { _id: auth.campaignCandidateId },
          { $set: { status: 'IN_PROGRESS' } }
        );

        await emitWebhookEvent(
          'candidate.started',
          auth.campaignCandidateId,
          {
            campaign_candidate_id: auth.campaignCandidateId,
            session_id: session._id,
            started_at: now.toISOString(),
            coding_deadline_at: session.coding_deadline_at
              ? session.coding_deadline_at.toISOString()
              : null,
          },
          config.allowLocalWebhooks
        );
      }

      let ccRecord = await CampaignCandidateModel.findById(auth.campaignCandidateId).lean();
      if (ccRecord && assessment.assessment_type !== 'PSYCHOMETRIC') {
        await syncCandidateVariantAssignments(ccRecord.campaign_id, assessment._id);
        ccRecord = await CampaignCandidateModel.findById(auth.campaignCandidateId).lean();
      }
      const effectiveAssessmentType =
        ccRecord?.assigned_assessment_type ?? assessment.assessment_type;

      const codingQueryFilter: Record<string, unknown> = {
        assessment_id: assessment._id,
        category: 'CODING',
        status: 'APPROVED',
      };
      if (ccRecord?.assigned_question_ids && ccRecord.assigned_question_ids.length > 0) {
        codingQueryFilter._id = { $in: ccRecord.assigned_question_ids };
      }

      const codingQuestions =
        effectiveAssessmentType === 'PSYCHOMETRIC'
          ? []
          : (
              await QuestionModel.find(codingQueryFilter)
                .sort({ display_order: 1 })
                .lean()
            ).map(projectQuestionForCandidate);

      const psychometricItems =
        effectiveAssessmentType === 'CODING' ? [] : getPublicPsychometricItems();

      const [draftDocs, finalSubDocs, psychDocs] = await Promise.all([
        CodingSubmissionModel.find({ session_id: session._id, is_final: false }).lean(),
        CodingSubmissionModel.find({ session_id: session._id, is_final: true })
          .sort({ submitted_at: -1 })
          .lean(),
        PsychometricResponseModel.find({ session_id: session._id }).lean(),
      ]);

      const rawQuestions = await QuestionModel.find({
        assessment_id: assessment._id,
        category: 'CODING',
      }).lean();
      const qById = new Map(rawQuestions.map((q) => [q._id, q]));

      const savedDrafts: CandidateDraftStateDTO[] = draftDocs.map((d) => ({
        question_id: d.question_id,
        language: d.language as AllowedLanguage,
        source_code: d.source_code,
        marked_for_review: Boolean(d.marked_for_review),
        updated_at: new Date(d.updated_at).toISOString(),
      }));

      const savedSubmissions: CandidateSubmissionSummaryDTO[] = await Promise.all(
        finalSubDocs.map((s) => buildSubmissionSummary(s, qById.get(s.question_id)))
      );

      const result: CandidateSessionStartDTO = {
        session_id: session._id,
        status: session.status as CandidateSessionStartDTO['status'],
        assessment_type: assessment.assessment_type,
        configuration: assessment.configuration,
        started_at: session.started_at!.toISOString(),
        coding_deadline_at: session.coding_deadline_at
          ? session.coding_deadline_at.toISOString()
          : null,
        server_time: new Date().toISOString(),
        coding_questions: codingQuestions,
        psychometric_items: psychometricItems,
        saved_drafts: savedDrafts,
        saved_submissions: savedSubmissions,
        saved_psychometric_responses: psychDocs.map((p) => ({
          item_code: p.item_code,
          dimension_code: p.dimension_code,
          response_value: p.response_value,
        })),
      };

      return result;
    });

    return reply.send(envelope(request.id, payload));
  });

  // 6. Lightweight server state & clock sync endpoint
  app.get('/api/v1/candidate/sessions/state', async (request, reply) => {
    const auth = await authenticateCandidate(request);

    const state = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }

      const [draftDocs, psychDocs] = await Promise.all([
        CodingSubmissionModel.find({ session_id: session._id, is_final: false }).lean(),
        PsychometricResponseModel.find({ session_id: session._id }).lean(),
      ]);

      return {
        session_id: session._id,
        status: session.status,
        server_time: new Date().toISOString(),
        coding_deadline_at: session.coding_deadline_at
          ? new Date(session.coding_deadline_at).toISOString()
          : null,
        saved_drafts_count: draftDocs.length,
        psychometric_answered_count: psychDocs.length,
      };
    });

    return reply.send(envelope(request.id, state));
  });

  // 7. Autosave coding draft
  app.put('/api/v1/candidate/sessions/coding/draft', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
      marked_for_review?: boolean;
    }>(CodingDraftSchema, request.body);

    const saved = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session || session.status !== 'IN_PROGRESS') {
        throw new AppError(409, ErrorCodes.FORBIDDEN, 'Assessment session is not active.');
      }

      const question = await QuestionModel.findOne({
        _id: body.question_id,
        assessment_id: session.assessment_id,
        category: 'CODING',
      }).lean();
      if (!question) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding question not found in this assessment.');
      }

      const doc = await CodingSubmissionModel.findOneAndUpdate(
        {
          session_id: session._id,
          question_id: body.question_id,
          is_final: false,
        },
        {
          $set: {
            language: body.language,
            source_code: body.source_code,
            marked_for_review: Boolean(body.marked_for_review),
            status: 'DRAFT',
            submitted_at: new Date(),
          },
        },
        { upsert: true, new: true }
      );

      return {
        question_id: doc.question_id,
        language: doc.language,
        marked_for_review: Boolean(doc.marked_for_review),
        saved_at: new Date(doc.updated_at).toISOString(),
      };
    });

    return reply.send(envelope(request.id, saved));
  });

  // 8. Run public sample test cases only (never touches hidden test cases)
  app.post('/api/v1/candidate/sessions/coding/run-sample', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
    }>(CodingRunSampleSchema, request.body);

    const result = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session || session.status !== 'IN_PROGRESS') {
        throw new AppError(409, ErrorCodes.FORBIDDEN, 'Assessment session is not active.');
      }

      if (
        session.coding_deadline_at &&
        Date.now() > new Date(session.coding_deadline_at).getTime() + DEADLINE_GRACE_MS
      ) {
        throw new AppError(
          409,
          ErrorCodes.SESSION_DEADLINE_EXCEEDED,
          'Coding section time limit has expired.'
        );
      }

      const assessment = await AssessmentModel.findById(session.assessment_id).lean();
      if (
        !assessment?.configuration.allowed_languages
          .map(normalizeLanguageCode)
          .includes(body.language)
      ) {
        throw new AppError(
          422,
          ErrorCodes.VALIDATION_ERROR,
          `Language "${body.language}" is not enabled for this assessment.`
        );
      }

      const question = await QuestionModel.findOne({
        _id: body.question_id,
        assessment_id: session.assessment_id,
        category: 'CODING',
      }).lean();
      if (!question) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding question not found.');
      }

      const variant = (question.variants ?? []).find((v: any) => v.language === body.language);
      // STRICT SECURITY INVARIANT: filter ONLY is_hidden === false
      const publicCases = (question.test_cases ?? [])
        .filter((tc: any) => tc.is_hidden === false)
        .sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0));

      const runOutput = await codeRunner.execute({
        language: body.language,
        source_code: body.source_code,
        driver_code: variant?.driver_code ?? '',
        test_cases: publicCases.map((tc: any) => ({
          test_case_id: tc.test_case_id,
          input_data: tc.input_data,
          expected_output: tc.expected_output,
        })),
        time_limit_ms: variant?.time_limit_ms ?? 2000,
        memory_limit_kb: variant?.memory_limit_kb ?? 262144,
      });

      const sampleResults = runOutput.results.map((r) => {
        const tc = publicCases.find((p: any) => p.test_case_id === r.test_case_id);
        return {
          test_case_id: r.test_case_id,
          input_data: tc?.input_data ?? '',
          expected_output: tc?.expected_output ?? '',
          actual_output: r.stdout,
          stderr: r.stderr,
          verdict: r.verdict,
          execution_time_ms: r.execution_time_ms,
        };
      });

      const passedSamples = sampleResults.filter((r) => r.verdict === 'PASSED').length;

      return {
        question_id: question._id,
        language: body.language,
        compile_error: runOutput.compile_error || undefined,
        passed_samples: passedSamples,
        total_samples: sampleResults.length,
        sample_results: sampleResults,
      };
    });

    return reply.send(envelope(request.id, result));
  });

  // 9. Submit code for server-authoritative evaluation (public + hidden test cases)
  app.post('/api/v1/candidate/sessions/coding/submit', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
    }>(CodingSubmitSchema, request.body);

    const queued = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session || session.status !== 'IN_PROGRESS') {
        throw new AppError(409, ErrorCodes.FORBIDDEN, 'Assessment session is not active.');
      }

      if (
        session.coding_deadline_at &&
        Date.now() > new Date(session.coding_deadline_at).getTime() + DEADLINE_GRACE_MS
      ) {
        throw new AppError(
          409,
          ErrorCodes.SESSION_DEADLINE_EXCEEDED,
          'Coding time limit has expired; new code submissions are closed.'
        );
      }

      const assessment = await AssessmentModel.findById(session.assessment_id).lean();
      if (
        !assessment?.configuration.allowed_languages
          .map(normalizeLanguageCode)
          .includes(body.language)
      ) {
        throw new AppError(
          422,
          ErrorCodes.VALIDATION_ERROR,
          `Language "${body.language}" is not enabled for this assessment.`
        );
      }

      const question = await QuestionModel.findOne({
        _id: body.question_id,
        assessment_id: session.assessment_id,
        category: 'CODING',
      }).lean();
      if (!question) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding question not found.');
      }

      // Persist latest draft alongside final submission
      await CodingSubmissionModel.findOneAndUpdate(
        { session_id: session._id, question_id: body.question_id, is_final: false },
        {
          $set: {
            language: body.language,
            source_code: body.source_code,
            status: 'DRAFT',
            submitted_at: new Date(),
          },
        },
        { upsert: true }
      );

      const submission = await CodingSubmissionModel.create({
        session_id: session._id,
        question_id: body.question_id,
        language: body.language,
        source_code: body.source_code,
        is_final: true,
        status: 'QUEUED',
        passed_cases: 0,
        total_cases: (question.test_cases ?? []).length,
        score_awarded: 0,
        max_score: question.max_score ?? 50,
        submitted_at: new Date(),
      });

      setImmediate(() => {
        void evaluateSubmissionWorker(auth.orgId, submission._id);
      });

      return {
        submission_id: submission._id,
        question_id: question._id,
        status: 'QUEUED' as const,
      };
    });

    return reply.status(202).send(envelope(request.id, queued));
  });

  // 10. Poll coding submission status (aggregate counts + public sample breakdown only)
  app.get('/api/v1/candidate/sessions/coding/submissions/:subId', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const { subId } = request.params as { subId: string };

    const summary = await TenantContext.run(auth.orgId, async () => {
      const sub = await CodingSubmissionModel.findOne({
        _id: subId,
        session_id: auth.sessionId,
      }).lean();

      if (!sub) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Coding submission not found.');
      }

      const question = await QuestionModel.findById(sub.question_id).lean();
      return buildSubmissionSummary(sub, question);
    });

    return reply.send(envelope(request.id, summary));
  });

  // 11. Upsert WBPI-40 psychometric responses
  app.put('/api/v1/candidate/sessions/psychometric/responses', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      responses: Array<{
        item_code: string;
        dimension_code: string;
        response_value: string;
        latency_ms: number;
      }>;
    }>(PsychometricResponseBatchSchema, request.body);

    const saved = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session || session.status !== 'IN_PROGRESS') {
        throw new AppError(409, ErrorCodes.FORBIDDEN, 'Assessment session is not active.');
      }

      for (const item of body.responses) {
        await PsychometricResponseModel.findOneAndUpdate(
          { session_id: session._id, item_code: item.item_code },
          {
            $set: {
              dimension_code: item.dimension_code,
              response_value: item.response_value,
              latency_ms: item.latency_ms,
              answered_at: new Date(),
            },
          },
          { upsert: true }
        );
      }

      const totalAnswered = await PsychometricResponseModel.countDocuments({
        session_id: session._id,
      });

      return {
        saved_count: body.responses.length,
        total_answered: totalAnswered,
        saved_at: new Date().toISOString(),
      };
    });

    return reply.send(envelope(request.id, saved));
  });

  // 12. Best-effort proctoring telemetry ingestion
  app.post('/api/v1/candidate/sessions/proctoring-events', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      events: Array<{
        event_type: string;
        severity: string;
        payload: Record<string, unknown>;
        occurred_at?: string;
      }>;
    }>(ProctoringEventBatchSchema, request.body);

    const recorded = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }

      const docs = body.events.map((ev) => ({
        organisation_id: auth.orgId,
        session_id: auth.sessionId,
        event_type: ev.event_type,
        severity: ev.severity,
        payload: ev.payload,
        occurred_at: ev.occurred_at ? new Date(ev.occurred_at) : new Date(),
      }));

      await ProctoringEventModel.insertMany(docs);
      return { recorded_count: docs.length };
    });

    return reply.status(202).send(envelope(request.id, recorded));
  });

  // 12b. Upload continuous media recording chunks (Screen+Mic, Camera+Mic, Audio)
  app.post('/api/v1/candidate/sessions/recordings', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const part = await request.file();
    if (!part) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Missing recording media file chunk.');
    }

    const query = request.query as {
      stream_type?: string;
      duration_seconds?: string;
    };
    const rawStream = String(query.stream_type ?? 'CAMERA_MIC').toUpperCase();
    const streamType: RecordingStreamType =
      rawStream === 'SCREEN_MIC' || rawStream === 'CAMERA_MIC' || rawStream === 'AUDIO'
        ? rawStream
        : 'CAMERA_MIC';
    const durationSeconds = Math.max(0, Math.round(Number(query.duration_seconds ?? 0) || 0));

    const chunkBuffer = await part.toBuffer();
    if (chunkBuffer.length === 0) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Empty recording chunk received.');
    }

    const saved = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }

      const stored = await recordingStorage.appendChunk({
        organisationId: auth.orgId,
        sessionId: auth.sessionId,
        streamType,
        chunk: chunkBuffer,
      });

      const doc = await SessionRecordingModel.findOneAndUpdate(
        { session_id: auth.sessionId, stream_type: streamType },
        {
          $set: {
            campaign_candidate_id: auth.campaignCandidateId,
            mime_type: part.mimetype || 'video/webm',
            storage_provider: stored.storage_provider,
            blob_path: stored.blob_path,
            size_bytes: stored.total_size_bytes,
            duration_seconds: durationSeconds,
          },
          $inc: { chunk_count: 1 },
        },
        { upsert: true, new: true }
      ).lean();

      return {
        recording_id: doc._id,
        stream_type: doc.stream_type,
        storage_provider: doc.storage_provider,
        size_bytes: doc.size_bytes,
        chunk_count: doc.chunk_count,
      };
    });

    return reply.status(202).send(envelope(request.id, saved));
  });

  // 12c. Persist live think-aloud spoken reasoning transcripts during coding
  app.post('/api/v1/candidate/sessions/think-aloud', async (request, reply) => {
    const auth = await authenticateCandidate(request);
    const body = validateZod<{
      segments: Array<{
        question_id?: string | null;
        text: string;
        is_final?: boolean;
        duration_seconds?: number;
        recorded_at?: string;
      }>;
    }>(ThinkAloudBatchSchema, request.body);

    const saved = await TenantContext.run(auth.orgId, async () => {
      const session = await AssessmentSessionModel.findById(auth.sessionId).lean();
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }

      const docs = body.segments
        .filter((s) => s.text.trim().length > 0)
        .map((s) => ({
          organisation_id: auth.orgId,
          session_id: auth.sessionId,
          question_id: s.question_id ?? null,
          text: s.text.trim().slice(0, 10000),
          duration_seconds: s.duration_seconds ?? 0,
          recorded_at: s.recorded_at ? new Date(s.recorded_at) : new Date(),
        }));

      if (docs.length > 0) {
        await ThinkAloudTranscriptModel.insertMany(docs);
      }
      return { saved_count: docs.length };
    });

    return reply.status(202).send(envelope(request.id, saved));
  });

  // 13. Finalize assessment session (Idempotency-Key protected)
  app.post('/api/v1/candidate/sessions/submit', async (request, reply) => {
    const auth = await authenticateCandidate(request, true);
    const body = request.body
      ? validateZod<{ confirm_incomplete?: boolean; reason?: 'CANDIDATE_SUBMIT' | 'TIMER_EXPIRED' }>(
          FinalSubmitSchema,
          request.body
        )
      : { reason: 'CANDIDATE_SUBMIT' as const };

    const idempotencyKey = String(request.headers['idempotency-key'] ?? '').trim();
    const requestHash = sha256Hex(
      JSON.stringify({ sessionId: auth.sessionId, reason: body?.reason ?? 'CANDIDATE_SUBMIT' })
    );

    const responsePayload = await TenantContext.run(auth.orgId, async () => {
      if (idempotencyKey) {
        const existingIdem = await IdempotencyKeyModel.findOne({
          idempotency_key: idempotencyKey,
        }).lean();
        if (existingIdem) {
          if (existingIdem.request_hash !== requestHash) {
            throw new AppError(
              409,
              ErrorCodes.IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD,
              'Idempotency-Key was already used with a different submission payload.'
            );
          }
          return { cached: true, body: existingIdem.response_body };
        }
      }

      const session = await AssessmentSessionModel.findById(auth.sessionId);
      if (!session) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Session not found.');
      }

      if (session.status === 'SUBMITTED' || session.status === 'TIMED_OUT') {
        throw new AppError(
          409,
          ErrorCodes.INVITE_ALREADY_SUBMITTED,
          'This assessment has already been submitted.'
        );
      }

      // Wait briefly if a coding submission is still evaluating in background
      for (let attempt = 0; attempt < 15; attempt += 1) {
        const finalCheckSubs = await CodingSubmissionModel.find({
          session_id: session._id,
          is_final: true,
        }).lean();
        const pending = finalCheckSubs.filter(
          (s) => s.status === 'QUEUED' || s.status === 'RUNNING'
        ).length;
        if (pending === 0) break;
        await new Promise((r) => setTimeout(r, 200));
      }

      const reason = body?.reason ?? 'CANDIDATE_SUBMIT';
      const submittedAt = new Date();
      session.submitted_at = submittedAt;
      session.submission_reason = reason;
      session.status = reason === 'TIMER_EXPIRED' ? 'TIMED_OUT' : 'SUBMITTED';
      session.active_jti = null; // Invalidate session JWT after finalization
      await session.save();

      const [org, assessment, cc] = await Promise.all([
        OrganisationModel.findById(auth.orgId).lean(),
        AssessmentModel.findById(session.assessment_id).lean(),
        CampaignCandidateModel.findById(auth.campaignCandidateId),
      ]);

      const campaign = cc
        ? await AssessmentCampaignModel.findById(cc.campaign_id).lean()
        : null;

      if (cc) {
        cc.status = 'REPORT_READY';
        await cc.save();
      }

      const report = await generateAssessmentReportForSession(session._id);

      await emitWebhookEvent(
        'assessment.submitted',
        auth.campaignCandidateId,
        {
          campaign_candidate_id: auth.campaignCandidateId,
          session_id: session._id,
          submitted_at: submittedAt.toISOString(),
          reason,
        },
        config.allowLocalWebhooks
      );

      await emitWebhookEvent(
        'report.generated',
        report.report_id,
        {
          report_id: report.report_id,
          campaign_candidate_id: report.campaign_candidate_id,
          external_candidate_id: report.external_candidate_id,
          coding_score_pct: report.coding_evaluation?.score_pct ?? null,
          integrity_signal: report.proctoring_summary.integrity_signal,
          generated_at: report.generated_at,
        },
        config.allowLocalWebhooks
      );

      await AuditLogModel.create({
        actor_type: 'CANDIDATE',
        actor_id: auth.campaignCandidateId,
        action: 'CANDIDATE_SESSION_SUBMITTED',
        resource_type: 'assessment_session',
        resource_id: session._id,
        metadata: { reason, report_id: report.report_id },
        ip_address: request.ip,
      });

      const codingTotal =
        assessment?.assessment_type === 'PSYCHOMETRIC'
          ? 0
          : await QuestionModel.countDocuments({
              assessment_id: session.assessment_id,
              category: 'CODING',
              status: 'APPROVED',
            });

      const finalSubs = await CodingSubmissionModel.find({
        session_id: session._id,
        is_final: true,
      }).lean();
      const submittedQuestionIds = new Set(finalSubs.map((s) => s.question_id));

      const psychTotal =
        assessment?.assessment_type === 'CODING' ? 0 : getPublicPsychometricItems().length;
      const psychAnswered = await PsychometricResponseModel.countDocuments({
        session_id: session._id,
      });

      const receipt: CandidateCompletionReceiptDTO = {
        receipt_id: `RCP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        session_id: session._id,
        campaign_title: campaign?.title ?? 'Assessment',
        organisation_name: org?.name ?? 'WelHire Test Labs',
        submitted_at: submittedAt.toISOString(),
        submission_reason: reason,
        coding_questions_submitted: submittedQuestionIds.size,
        coding_questions_total: codingTotal,
        psychometric_items_answered: psychAnswered,
        psychometric_items_total: psychTotal,
      };

      const fullEnvelope = envelope(request.id, receipt);

      if (idempotencyKey) {
        await IdempotencyKeyModel.create({
          idempotency_key: idempotencyKey,
          request_hash: requestHash,
          response_status: 200,
          response_body: fullEnvelope,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }

      return { cached: false, body: fullEnvelope };
    });

    return reply.status(200).send(responsePayload.body);
  });
}
