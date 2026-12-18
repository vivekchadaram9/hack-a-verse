import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AllowedLanguageSchema,
  DifficultySchema,
  ErrorCodes,
  GenerateQuestionsSchema,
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
import { GeneratedQuestionSpec, ILLMProvider } from '../ai/llmProvider';
import { recordAuditLog, requireRecruiterAuth } from '../auth/authGuard';
import { ICodeRunner } from '../execution/sandboxRunner';
import { JobQueueService } from '../jobs/jobQueueService';
import { emitWebhookEvent } from '../webhooks/webhookService';

const UpdateQuestionSchema = z
  .object({
    title: z.string().min(3).max(200).optional(),
    prompt_markdown: z.string().min(10).max(20000).optional(),
    difficulty: DifficultySchema.optional(),
    max_score: z.number().int().min(1).max(500).optional(),
    constraints: z.array(z.string()).optional(),
    evaluation_criteria: z.array(z.string()).optional(),
    status: z.enum(['DRAFT', 'APPROVED', 'ARCHIVED']).optional(),
  })
  .strict();

export async function validateQuestionWithReferenceSolution(
  spec: GeneratedQuestionSpec,
  codeRunner: ICodeRunner
): Promise<{
  validated: boolean;
  summary: Record<string, unknown>;
}> {
  // Find a runnable variant that has both reference_solution and driver_code (TypeScript or Python)
  const runnable =
    spec.variants.find((v) => v.language === 'typescript' && v.reference_solution && v.driver_code) ??
    spec.variants.find((v) => v.language === 'python' && v.reference_solution && v.driver_code);

  if (!runnable) {
    return {
      validated: false,
      summary: { reason: 'No runnable reference solution available for selected languages' },
    };
  }

  const runRes = await codeRunner.execute({
    language: runnable.language,
    source_code: runnable.reference_solution,
    driver_code: runnable.driver_code,
    test_cases: spec.test_cases.map((tc) => ({
      test_case_id: tc.test_case_id,
      input_data: tc.input_data,
      expected_output: tc.expected_output,
    })),
    time_limit_ms: runnable.time_limit_ms,
    memory_limit_kb: runnable.memory_limit_kb,
  });

  if (runRes.compile_error) {
    return {
      validated: false,
      summary: {
        language: runnable.language,
        compile_error: runRes.compile_error,
        passed: 0,
        total: spec.test_cases.length,
      },
    };
  }

  const passed = runRes.results.filter((r) => r.verdict === 'PASSED').length;
  const total = spec.test_cases.length;
  const validated = total > 0 && passed === total;

  return {
    validated,
    summary: {
      language: runnable.language,
      passed,
      total,
      all_passed: validated,
      validated_at: new Date().toISOString(),
    },
  };
}

export async function selectOneVariantPerSlot(
  assessmentId: string,
  candidateIndex: number
): Promise<string[]> {
  const approvedCoding = await QuestionModel.find({
    assessment_id: assessmentId,
    category: 'CODING',
    status: 'APPROVED',
  })
    .sort({ display_order: 1, variant_group: 1 })
    .lean();

  if (approvedCoding.length === 0) return [];

  const byBlueprint = new Map<string, typeof approvedCoding>();
  for (const q of approvedCoding) {
    const bpKey = q.blueprint_id || `slot-${q.display_order}`;
    const group = byBlueprint.get(bpKey) ?? [];
    group.push(q);
    byBlueprint.set(bpKey, group);
  }

  const assigned: string[] = [];
  for (const variants of byBlueprint.values()) {
    const chosen = variants[candidateIndex % variants.length];
    assigned.push(chosen._id);
  }
  return assigned;
}

export async function syncCandidateVariantAssignments(
  campaignId: string,
  assessmentId: string
): Promise<void> {
  const approved = await QuestionModel.find({
    assessment_id: assessmentId,
    category: 'CODING',
    status: 'APPROVED',
  })
    .sort({ display_order: 1, variant_group: 1 })
    .lean();

  if (approved.length === 0) return;

  const byBlueprint = new Map<string, typeof approved>();
  for (const q of approved) {
    const bpKey = q.blueprint_id || `slot-${q.display_order}`;
    const group = byBlueprint.get(bpKey) ?? [];
    group.push(q);
    byBlueprint.set(bpKey, group);
  }
  const approvedIds = new Set(approved.map((q) => q._id));
  const slotCount = byBlueprint.size;

  const roster = await CampaignCandidateModel.find({ campaign_id: campaignId }).sort({
    created_at: 1,
  });

  const variantArrays = Array.from(byBlueprint.values());
  for (let i = 0; i < roster.length; i += 1) {
    const cc = roster[i];
    const current: string[] = (cc.assigned_question_ids as string[]) ?? [];
    const needsReassign =
      current.length !== slotCount || current.some((id: string) => !approvedIds.has(id));
    if (needsReassign) {
      cc.assigned_question_ids = variantArrays.map((variants) => variants[i % variants.length]._id);
      await cc.save();
    }
  }
}

export async function generateAndValidateAssessmentQuestions(params: {
  campaignId: string;
  questionCount: number;
  variantCountPerSlot: number;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'MIXED';
  allowedLanguages: Array<'typescript' | 'python' | 'java' | 'go' | 'cpp'>;
  llm: ILLMProvider;
  codeRunner: ICodeRunner;
  allowLocalWebhooks: boolean;
}) {
  const [campaign, assessment, jd] = await Promise.all([
    AssessmentCampaignModel.findById(params.campaignId).lean(),
    AssessmentModel.findOne({ campaign_id: params.campaignId }),
    JobDescriptionModel.findOne({ campaign_id: params.campaignId }).lean(),
  ]);

  if (!campaign || !assessment) {
    throw new AppError(404, ErrorCodes.NOT_FOUND, 'Campaign or assessment not found.');
  }

  if (assessment.is_locked) {
    const activeCount = await AssessmentSessionModel.countDocuments({
      assessment_id: assessment._id,
      status: { $in: ['IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT'] },
    });
    if (activeCount > 0) {
      throw new AppError(
        409,
        ErrorCodes.VALIDATION_ERROR,
        'Cannot regenerate questions while active candidate sessions exist.'
      );
    }
  }

  const generated = await params.llm.generateQuestionBlueprints({
    skills: (jd?.skills as any[]) ?? [],
    difficulty: params.difficulty,
    seniority: (campaign.target_seniority as any) ?? 'MID',
    questionCount: params.questionCount,
    variantCountPerSlot: params.variantCountPerSlot,
    allowedLanguages: params.allowedLanguages,
    durationMinutes: assessment.configuration?.coding_duration_minutes ?? 45,
  });

  // Validate all generated variants concurrently against their reference solutions in the sandbox
  await QuestionModel.deleteMany({ assessment_id: assessment._id, category: 'CODING' });

  const docsToCreate = await Promise.all(
    generated.questions.map(async (spec) => {
      const validation = await validateQuestionWithReferenceSolution(spec, params.codeRunner);
      return {
        _id: crypto.randomUUID(),
        assessment_id: assessment._id,
        blueprint_id: spec.blueprint_id,
        variant_group: spec.variant_group,
        category: 'CODING' as const,
        question_type: 'ALGORITHM' as const,
        title: spec.title,
        prompt_markdown: spec.prompt_markdown,
        difficulty: spec.difficulty,
        max_score: spec.max_score,
        display_order: spec.display_order,
        skill_tags: spec.skill_tags,
        constraints: spec.constraints,
        input_format: spec.input_format,
        output_format: spec.output_format,
        example_explanation: spec.example_explanation,
        expected_complexity: spec.expected_complexity,
        evaluation_criteria: spec.evaluation_criteria,
        rubric: spec.rubric,
        reference_validated: validation.validated,
        reference_validation_summary: validation.summary,
        status: (validation.validated ? 'APPROVED' : 'DRAFT') as 'APPROVED' | 'DRAFT',
        variants: spec.variants,
        test_cases: spec.test_cases,
      };
    })
  );

  const inserted = docsToCreate.length > 0 ? await QuestionModel.insertMany(docsToCreate) : [];
  const persistedQuestions = inserted.map((doc) => doc.toObject());

  await AssessmentModel.updateOne(
    { _id: assessment._id },
    { $set: { status: 'READY' } }
  );

  await syncCandidateVariantAssignments(params.campaignId, assessment._id);

  await emitWebhookEvent(
    'assessment.generated',
    assessment._id,
    {
      campaign_id: params.campaignId,
      assessment_id: assessment._id,
      question_count: persistedQuestions.length,
      validated_count: persistedQuestions.filter((q) => q.reference_validated).length,
    },
    params.allowLocalWebhooks
  );

  return {
    assessment_id: assessment._id,
    questions: persistedQuestions,
    provider_mode: generated.provider_mode,
  };
}

export async function registerAssessmentRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    llm: ILLMProvider;
    codeRunner: ICodeRunner;
    jobs: JobQueueService;
  }
): Promise<void> {
  const { config, llm, codeRunner, jobs } = deps;

  jobs.registerHandler('QUESTION_GENERATION', async (payload) => {
    return generateAndValidateAssessmentQuestions({
      campaignId: String(payload.campaign_id),
      questionCount: Number(payload.question_count ?? 2),
      variantCountPerSlot: Number(payload.variant_count_per_slot ?? 2),
      difficulty: (payload.difficulty as any) ?? 'MEDIUM',
      allowedLanguages: (payload.allowed_languages as any) ?? ['typescript', 'python'],
      llm,
      codeRunner,
      allowLocalWebhooks: config.allowLocalWebhooks,
    });
  });

  app.post('/api/v1/campaigns/:id/questions/generate', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };
    assertNoUnsafeKeys(request.body);

    const parsed = GenerateQuestionsSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid question generation options.');
    }

    const jobRes = await TenantContext.run(claims.org_id, async () =>
      jobs.enqueue(
        'QUESTION_GENERATION',
        id,
        {
          campaign_id: id,
          question_count: parsed.data.question_count,
          variant_count_per_slot: parsed.data.variant_count_per_slot,
          difficulty: parsed.data.difficulty,
          allowed_languages: parsed.data.allowed_languages,
        },
        { syncWait: !parsed.data.async }
      )
    );

    if (parsed.data.async) {
      return reply.status(202).send({
        success: true,
        data: { job_id: jobRes.job_id, status: jobRes.status },
        meta: { request_id: request.id },
      });
    }

    return reply.send({
      success: true,
      data: jobRes.result,
      meta: { request_id: request.id },
    });
  });

  app.get('/api/v1/campaigns/:id/questions', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config);
    const { id } = request.params as { id: string };

    const questions = await TenantContext.run(claims.org_id, async () => {
      const assessment = await AssessmentModel.findOne({ campaign_id: id }).lean();
      if (!assessment) return [];
      const docs = await QuestionModel.find({ assessment_id: assessment._id })
        .sort({ display_order: 1, variant_group: 1 })
        .lean();

      // Recruiter review: return public test cases + metadata summary of hidden cases (counts & categories)
      return docs.map((q) => ({
        ...q,
        public_test_cases: q.test_cases.filter((tc: any) => !tc.is_hidden),
        hidden_test_metadata: {
          total_hidden: q.test_cases.filter((tc: any) => tc.is_hidden).length,
          categories: q.test_cases
            .filter((tc: any) => tc.is_hidden)
            .reduce((acc: Record<string, number>, tc: any) => {
              const cat = tc.case_category ?? 'HIDDEN';
              acc[cat] = (acc[cat] ?? 0) + 1;
              return acc;
            }, {}),
        },
        variants: q.variants.map((v: any) => ({
          variant_id: v.variant_id,
          language: v.language,
          starter_code: v.starter_code,
          time_limit_ms: v.time_limit_ms,
          memory_limit_kb: v.memory_limit_kb,
          has_reference_solution: Boolean(v.reference_solution),
        })),
      }));
    });

    return reply.send({
      success: true,
      data: { questions },
      meta: { request_id: request.id },
    });
  });

  app.patch('/api/v1/campaigns/:id/questions/:qId', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, qId } = request.params as { id: string; qId: string };
    assertNoUnsafeKeys(request.body);

    const parsed = UpdateQuestionSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Invalid question update payload.');
    }

    const updated = await TenantContext.run(claims.org_id, async () => {
      const assessment = await AssessmentModel.findOne({ campaign_id: id }).lean();
      if (!assessment) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment not found.');
      }
      if (assessment.is_locked) {
        const activeCount = await AssessmentSessionModel.countDocuments({
          assessment_id: assessment._id,
          status: { $in: ['IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT'] },
        });
        if (activeCount > 0) {
          throw new AppError(
            409,
            ErrorCodes.VALIDATION_ERROR,
            'Assessment is locked because active candidate sessions exist.'
          );
        }
      }

      const doc = await QuestionModel.findOneAndUpdate(
        { _id: qId, assessment_id: assessment._id },
        { $set: parsed.data },
        { new: true }
      ).lean();
      if (!doc) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Question not found.');
      }
      return doc;
    });

    return reply.send({
      success: true,
      data: updated,
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns/:id/questions/:qId/regenerate', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id, qId } = request.params as { id: string; qId: string };

    const result = await TenantContext.run(claims.org_id, async () => {
      const assessment = await AssessmentModel.findOne({ campaign_id: id }).lean();
      if (!assessment) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment not found.');
      if (assessment.is_locked) {
        throw new AppError(409, ErrorCodes.VALIDATION_ERROR, 'Unlock or create a new version before modifying.');
      }
      const existing = await QuestionModel.findOne({ _id: qId, assessment_id: assessment._id });
      if (!existing) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Question not found.');

      const jd = await JobDescriptionModel.findOne({ campaign_id: id }).lean();
      const generated = await llm.generateQuestionBlueprints({
        skills: (jd?.skills as any[]) ?? [],
        difficulty: (existing.difficulty as any) ?? 'MEDIUM',
        seniority: 'MID',
        questionCount: 2,
        variantCountPerSlot: 2,
        allowedLanguages: (assessment.configuration?.allowed_languages as any) ?? ['typescript', 'python'],
        durationMinutes: assessment.configuration?.coding_duration_minutes ?? 45,
      });

      const replacement =
        generated.questions.find((q) => q.title !== existing.title) ?? generated.questions[0];
      const validation = await validateQuestionWithReferenceSolution(replacement, codeRunner);

      existing.title = replacement.title;
      existing.prompt_markdown = replacement.prompt_markdown;
      existing.input_format = replacement.input_format;
      existing.output_format = replacement.output_format;
      existing.constraints = replacement.constraints;
      existing.example_explanation = replacement.example_explanation;
      existing.expected_complexity = replacement.expected_complexity;
      existing.evaluation_criteria = replacement.evaluation_criteria;
      existing.rubric = replacement.rubric;
      existing.variants = replacement.variants as any;
      existing.test_cases = replacement.test_cases as any;
      existing.reference_validated = validation.validated;
      existing.reference_validation_summary = validation.summary;
      existing.status = validation.validated ? 'APPROVED' : 'DRAFT';
      await existing.save();

      return existing.toObject();
    });

    return reply.send({
      success: true,
      data: result,
      meta: { request_id: request.id },
    });
  });

  app.post('/api/v1/campaigns/:id/assessment/lock', async (request, reply) => {
    const claims = await requireRecruiterAuth(request, config, ['ORG_ADMIN', 'RECRUITER']);
    const { id } = request.params as { id: string };

    const assessment = await TenantContext.run(claims.org_id, async () => {
      const doc = await AssessmentModel.findOne({ campaign_id: id });
      if (!doc) throw new AppError(404, ErrorCodes.NOT_FOUND, 'Assessment not found.');

      if (doc.assessment_type === 'CODING' || doc.assessment_type === 'COMBINED') {
        const codingQuestions = await QuestionModel.find({
          assessment_id: doc._id,
          category: 'CODING',
        }).lean();

        if (codingQuestions.length === 0) {
          throw new AppError(422, ErrorCodes.VALIDATION_ERROR, 'Generate coding questions before locking.');
        }

        const unvalidated = codingQuestions.filter((q) => !q.reference_validated);
        if (unvalidated.length > 0) {
          throw new AppError(
            422,
            ErrorCodes.VALIDATION_ERROR,
            `All coding questions must pass reference-solution validation before locking (${unvalidated.length} unvalidated).`
          );
        }
      }

      doc.is_locked = true;
      doc.status = 'LOCKED';
      doc.approved_at = new Date();
      doc.approved_by = claims.sub;
      await doc.save();

      await AssessmentCampaignModel.updateOne({ _id: id }, { $set: { status: 'READY' } });
      await syncCandidateVariantAssignments(id, doc._id);

      await recordAuditLog({
        actorType: 'USER',
        actorId: claims.sub,
        action: 'ASSESSMENT_APPROVED_AND_LOCKED',
        resourceType: 'assessment',
        resourceId: doc._id,
        ipAddress: request.ip,
      });

      return doc.toObject();
    });

    return reply.send({
      success: true,
      data: assessment,
      meta: { request_id: request.id },
    });
  });
}
