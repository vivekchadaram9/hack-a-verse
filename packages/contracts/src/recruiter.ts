import { z } from 'zod';
import {
  AllowedLanguageSchema,
  AssessmentConfigurationSchema,
  AssessmentTypeSchema,
  DifficultySchema,
  DimensionCodeSchema,
} from './candidate';
import { WebhookEventTypeSchema } from './reports';

export const RoleCodeSchema = z.enum([
  'PLATFORM_SUPER_ADMIN',
  'ORG_ADMIN',
  'RECRUITER',
  'HIRING_MANAGER',
]);
export type RoleCode = z.infer<typeof RoleCodeSchema>;

export const CampaignStatusSchema = z.enum([
  'DRAFT',
  'PROCESSING',
  'READY',
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'CLOSED',
  'ARCHIVED',
]);
export type CampaignStatus = z.infer<typeof CampaignStatusSchema>;

export const SenioritySchema = z.enum(['INTERN', 'JUNIOR', 'MID', 'SENIOR', 'STAFF']);
export type Seniority = z.infer<typeof SenioritySchema>;

export const SkillCategorySchema = z.enum([
  'TECHNICAL',
  'LANGUAGE',
  'FRAMEWORK',
  'DATABASE',
  'TOOL',
  'CLOUD',
  'ARCHITECTURE',
  'DSA',
  'SOFT_SKILL',
  'DOMAIN',
]);
export type SkillCategory = z.infer<typeof SkillCategorySchema>;

export const SkillImportanceSchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);
export type SkillImportance = z.infer<typeof SkillImportanceSchema>;

export const SkillProficiencySchema = z.enum([
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
  'EXPERT',
]);
export type SkillProficiency = z.infer<typeof SkillProficiencySchema>;

export const ExtractedSkillSchema = z
  .object({
    skill_id: z.string().min(1).optional(),
    name: z.string().min(1).max(120),
    category: SkillCategorySchema.default('TECHNICAL'),
    importance: SkillImportanceSchema.default('HIGH'),
    proficiency: SkillProficiencySchema.default('INTERMEDIATE'),
    required: z.boolean().default(true),
    weightage: z.number().min(0).max(100).default(10),
    evidence: z.string().max(600).default(''),
    confidence: z.number().min(0).max(1).default(0.9),
    source: z.enum(['AI_EXTRACTED', 'MANUAL']).default('AI_EXTRACTED'),
    is_selected: z.boolean().default(true),
  })
  .strict();
export type ExtractedSkill = z.infer<typeof ExtractedSkillSchema>;

export const RegisterOrgSchema = z
  .object({
    organisation_name: z.string().min(2).max(150),
    full_name: z.string().min(2).max(120),
    email: z.string().email().max(320),
    password: z.string().min(8).max(128),
    industry: z.string().max(80).optional(),
  })
  .strict();

export const LoginSchema = z
  .object({
    email: z.string().email().max(320),
    password: z.string().min(1).max(128),
  })
  .strict();

export const CreateTeamUserSchema = z
  .object({
    full_name: z.string().min(2).max(120),
    email: z.string().email().max(320),
    role: z.enum(['ORG_ADMIN', 'RECRUITER', 'HIRING_MANAGER']),
    password: z.string().min(8).max(128).optional(),
  })
  .strict();

export const CreateCampaignSchema = z
  .object({
    title: z.string().min(3).max(180),
    job_title: z.string().min(2).max(180).optional(),
    department: z.string().max(100).optional(),
    target_seniority: SenioritySchema.default('MID'),
    assessment_type: AssessmentTypeSchema.default('COMBINED'),
    duration_minutes: z.number().int().min(5).max(300).default(45),
    candidate_instructions: z.string().max(4000).optional(),
    min_experience_years: z.number().min(0).max(50).optional(),
    max_experience_years: z.number().min(0).max(50).optional(),
    external_campaign_id: z.string().max(120).optional(),
  })
  .strict();

export const UpdateCampaignSchema = CreateCampaignSchema.partial().extend({
  status: CampaignStatusSchema.optional(),
  scheduled_start_at: z.string().datetime().nullable().optional(),
  scheduled_end_at: z.string().datetime().nullable().optional(),
  timezone: z.string().max(64).optional(),
});

export const SubmitJdTextSchema = z
  .object({
    raw_text: z.string().min(30).max(50000),
    source_type: z.enum(['MANUAL', 'TXT', 'PDF', 'DOCX']).default('MANUAL'),
    async: z.boolean().default(true),
  })
  .strict();

export const UpdateSkillsSchema = z
  .object({
    skills: z.array(ExtractedSkillSchema).min(1).max(60),
    min_experience_years: z.number().min(0).max(50).optional(),
    max_experience_years: z.number().min(0).max(50).optional(),
    target_seniority: SenioritySchema.optional(),
  })
  .strict();

export const PsychometricConfigSchema = z
  .object({
    duration_minutes: z.number().int().min(5).max(90).default(15),
    question_count: z.number().int().min(8).max(40).default(40),
    dimensions: z.array(DimensionCodeSchema).min(1).max(8).default([
      'DOM',
      'EXT',
      'PAT',
      'FRM',
      'DEC',
      'ADP',
      'LED',
      'COL',
    ]),
    report_visibility: z
      .enum(['RECRUITER_ONLY', 'RECRUITER_AND_CANDIDATE'])
      .default('RECRUITER_ONLY'),
  })
  .strict();

export const CampaignConfigurationSchema = z
  .object({
    assessment_type: AssessmentTypeSchema,
    coding_config: AssessmentConfigurationSchema.extend({
      question_count: z.number().int().min(1).max(6).default(2),
      difficulty_distribution: z
        .object({
          easy: z.number().int().min(0).max(6).default(0),
          medium: z.number().int().min(0).max(6).default(1),
          hard: z.number().int().min(0).max(6).default(1),
        })
        .optional(),
      equivalent_variants_enabled: z.boolean().default(true),
      variant_count_per_slot: z.number().int().min(1).max(3).default(2),
      skill_weightage: z.record(z.number().min(0).max(100)).optional(),
    }),
    psychometric_config: PsychometricConfigSchema.optional(),
  })
  .strict();

export const GenerateQuestionsSchema = z
  .object({
    question_count: z.number().int().min(1).max(6).default(2),
    variant_count_per_slot: z.number().int().min(1).max(3).default(2),
    difficulty: DifficultySchema.default('MEDIUM'),
    allowed_languages: z
      .array(AllowedLanguageSchema)
      .min(1)
      .default(['typescript', 'python']),
    async: z.boolean().default(true),
  })
  .strict();

export const ManualCandidateItemSchema = z
  .object({
    candidate_number: z.string().min(1).max(64).optional(),
    full_name: z.string().min(2).max(140),
    email: z.string().email().max(320),
    years_of_experience: z.number().min(0).max(60).default(0),
    external_candidate_id: z.string().max(120).optional(),
    assigned_assessment_type: AssessmentTypeSchema.optional(),
  })
  .strict();

export const ConfirmCandidatesImportSchema = z
  .object({
    candidates: z.array(ManualCandidateItemSchema).min(1).max(500),
    default_assessment_type: AssessmentTypeSchema.optional(),
  })
  .strict();

export const ScheduleCampaignSchema = z
  .object({
    scheduled_start_at: z.string().datetime().optional(),
    expires_at: z.string().datetime(),
    timezone: z.string().max(64).default('UTC'),
    candidate_instructions: z.string().max(4000).optional(),
    campaign_candidate_ids: z.array(z.string()).optional(),
    suppress_email: z.boolean().default(false),
  })
  .strict();

export const CreateApiKeySchema = z
  .object({
    name: z.string().min(2).max(100),
    scopes: z
      .array(
        z.enum([
          'campaigns:read',
          'campaigns:write',
          'candidates:write',
          'reports:read',
          'webhooks:manage',
        ])
      )
      .min(1),
    expires_in_days: z.number().int().min(1).max(365).default(180),
  })
  .strict();

export const CreateWebhookEndpointSchema = z
  .object({
    url: z.string().url().max(1000),
    description: z.string().max(200).optional(),
    subscribed_events: z.array(WebhookEventTypeSchema).min(1),
    event_version: z.string().default('2026-12-01'),
  })
  .strict();
