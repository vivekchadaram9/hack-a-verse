import { z } from 'zod';

export const AssessmentTypeSchema = z.enum(['CODING', 'PSYCHOMETRIC', 'COMBINED']);
export type AssessmentType = z.infer<typeof AssessmentTypeSchema>;

export const DifficultySchema = z.enum(['EASY', 'MEDIUM', 'HARD', 'MIXED']);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const AllowedLanguageSchema = z.enum([
  'typescript',
  'python',
  'java',
  'go',
  'cpp',
]);
export type AllowedLanguage = z.infer<typeof AllowedLanguageSchema>;

export const LANGUAGE_DISPLAY_LABELS: Record<AllowedLanguage, string> = {
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  go: 'Go',
  cpp: 'C++',
};

export function normalizeLanguageCode(lang: string): AllowedLanguage {
  const lower = String(lang ?? '').trim().toLowerCase();
  if (lower === 'c++' || lower === 'cpp') return 'cpp';
  if (lower === 'python' || lower === 'py') return 'python';
  if (lower === 'java') return 'java';
  if (lower === 'go' || lower === 'golang') return 'go';
  return 'typescript';
}

export function formatLanguageLabel(lang: string): string {
  const lower = String(lang ?? '').trim().toLowerCase();
  if (lower === 'c++' || lower === 'cpp') return 'C++';
  if (lower === 'typescript' || lower === 'ts') return 'TypeScript';
  if (lower === 'python' || lower === 'py') return 'Python';
  if (lower === 'java') return 'Java';
  if (lower === 'go' || lower === 'golang') return 'Go';
  return lang;
}

export const DimensionCodeSchema = z.enum([
  'DOM',
  'EXT',
  'PAT',
  'FRM',
  'DEC',
  'ADP',
  'LED',
  'COL',
]);
export type DimensionCode = z.infer<typeof DimensionCodeSchema>;

export const ProctoringEventTypeSchema = z.enum([
  'TAB_SWITCH',
  'WINDOW_BLUR',
  'FULLSCREEN_EXIT',
  'PASTE_BURST',
  'CLIPBOARD_ATTEMPT',
  'SCREEN_SHARE_ENDED',
  'CAMERA_LOST',
  'SNAPSHOT_CAPTURED',
  'NETWORK_DISCONNECTED',
  'SESSION_INTERRUPTED',
  'MULTIPLE_FACES_DETECTED',
  'THINK_ALOUD_SILENCE',
]);
export type ProctoringEventType = z.infer<typeof ProctoringEventTypeSchema>;

export const ProctoringSeveritySchema = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH']);
export type ProctoringSeverity = z.infer<typeof ProctoringSeveritySchema>;

export const AssessmentConfigurationSchema = z
  .object({
    difficulty: DifficultySchema,
    coding_duration_minutes: z.number().int().min(0).max(240),
    psychometric_soft_minutes: z.number().int().min(0).max(90).default(15),
    allowed_languages: z.array(AllowedLanguageSchema),
    enable_camera_proctoring: z.boolean().default(false),
    enable_mic_check: z.boolean().default(false),
    enable_screen_share: z.boolean().default(false),
    enable_tab_monitoring: z.boolean().default(true),
    max_tab_switches_warning: z.number().int().min(1).max(50).default(3),
    pass_threshold_pct: z.number().int().min(0).max(100).default(60),
    auto_submit_on_expiry: z.boolean().default(true),
    allow_question_flagging: z.boolean().default(true),
  })
  .strict();

export type AssessmentConfiguration = z.infer<typeof AssessmentConfigurationSchema>;

export const OtpRequestSchema = z
  .object({
    invite_token: z.string().min(16).max(256),
    confirmed_email: z.string().email().max(320).optional(),
  })
  .strict();
export type OtpRequestInput = z.infer<typeof OtpRequestSchema>;

export const OtpVerifySchema = z
  .object({
    invite_token: z.string().min(16).max(256),
    otp_code: z.string().regex(/^[0-9]{6}$/, 'OTP must be a 6-digit numeric code'),
  })
  .strict();
export type OtpVerifyInput = z.infer<typeof OtpVerifySchema>;

export const DeviceInfoSchema = z
  .object({
    browser_name: z.string().max(100),
    browser_version: z.string().max(64),
    os_name: z.string().max(100),
    viewport_width: z.number().int().min(0).max(10000),
    viewport_height: z.number().int().min(0).max(10000),
    is_mobile_or_tablet: z.boolean(),
    user_agent_summary: z.string().max(300).optional(),
  })
  .strict();
export type DeviceInfo = z.infer<typeof DeviceInfoSchema>;

export const ReadinessChecksPayloadSchema = z
  .object({
    browser_supported: z.boolean(),
    viewport_ok: z.boolean(),
    javascript_enabled: z.boolean().default(true),
    storage_available: z.boolean(),
    camera_status: z.enum(['PASSED', 'DENIED', 'UNAVAILABLE', 'NOT_REQUIRED']),
    mic_status: z.enum(['PASSED', 'DENIED', 'UNAVAILABLE', 'NOT_REQUIRED']),
    screen_share_status: z.enum(['PASSED', 'DENIED', 'UNAVAILABLE', 'NOT_REQUIRED']),
    network_status: z.enum(['OPTIMAL', 'FAIR', 'UNSTABLE', 'FAILED']),
    latency_ms: z.number().min(0).max(60000),
    websocket_supported: z.boolean().optional(),
  })
  .strict();
export type ReadinessChecksPayload = z.infer<typeof ReadinessChecksPayloadSchema>;

export const ReadinessSubmitSchema = z
  .object({
    consent_accepted: z.literal(true, {
      errorMap: () => ({ message: 'Consent must be explicitly accepted before continuing.' }),
    }),
    consent_scopes: z
      .object({
        data_processing: z.literal(true),
        proctoring_monitoring: z.boolean(),
        psychometric_disclosure: z.boolean(),
      })
      .strict()
      .optional(),
    device_info: DeviceInfoSchema,
    readiness_checks: ReadinessChecksPayloadSchema,
  })
  .strict();
export type ReadinessSubmitInput = z.infer<typeof ReadinessSubmitSchema>;

export const CodingDraftSchema = z
  .object({
    question_id: z.string().uuid(),
    language: AllowedLanguageSchema,
    source_code: z.string().max(100000),
    marked_for_review: z.boolean().optional(),
  })
  .strict();
export type CodingDraftInput = z.infer<typeof CodingDraftSchema>;

export const CodingRunSampleSchema = z
  .object({
    question_id: z.string().uuid(),
    language: AllowedLanguageSchema,
    source_code: z.string().min(1).max(100000),
  })
  .strict();
export type CodingRunSampleInput = z.infer<typeof CodingRunSampleSchema>;

export const CodingSubmitSchema = z
  .object({
    question_id: z.string().uuid(),
    language: AllowedLanguageSchema,
    source_code: z.string().min(1).max(100000),
  })
  .strict();
export type CodingSubmitInput = z.infer<typeof CodingSubmitSchema>;

export const PsychometricResponseItemSchema = z
  .object({
    item_code: z.string().min(2).max(64),
    dimension_code: DimensionCodeSchema,
    response_value: z.string().min(1).max(32),
    latency_ms: z.number().int().min(0).max(3600000).default(0),
  })
  .strict();

export const PsychometricResponseBatchSchema = z
  .object({
    responses: z.array(PsychometricResponseItemSchema).min(1).max(50),
  })
  .strict();
export type PsychometricResponseBatchInput = z.infer<
  typeof PsychometricResponseBatchSchema
>;

export const ProctoringEventItemSchema = z
  .object({
    event_type: ProctoringEventTypeSchema,
    severity: ProctoringSeveritySchema.default('INFO'),
    payload: z.record(z.unknown()).default({}),
    occurred_at: z.string().datetime().optional(),
  })
  .strict();

export const ProctoringEventBatchSchema = z
  .object({
    events: z.array(ProctoringEventItemSchema).min(1).max(50),
  })
  .strict();
export type ProctoringEventBatchInput = z.infer<typeof ProctoringEventBatchSchema>;

export const FinalSubmitSchema = z
  .object({
    confirm_incomplete: z.boolean().optional(),
    reason: z.enum(['CANDIDATE_SUBMIT', 'TIMER_EXPIRED']).default('CANDIDATE_SUBMIT'),
  })
  .strict()
  .optional();
export type FinalSubmitInput = z.infer<typeof FinalSubmitSchema>;

export const ThinkAloudSegmentSchema = z
  .object({
    question_id: z.string().max(128).nullable().optional(),
    text: z.string().min(1).max(10000),
    is_final: z.boolean().default(true),
    duration_seconds: z.number().min(0).max(3600).default(0),
    recorded_at: z.string().datetime().optional(),
  })
  .strict();

export const ThinkAloudBatchSchema = z
  .object({
    segments: z.array(ThinkAloudSegmentSchema).min(1).max(100),
  })
  .strict();

// Candidate DTOs (public projections only; hidden test cases and reference solutions stripped)
export interface PublicTestCaseDTO {
  test_case_id: string;
  input_data: string;
  expected_output: string;
  explanation?: string;
  display_order: number;
}

export interface QuestionVariantPublicDTO {
  variant_id: string;
  language: AllowedLanguage;
  starter_code: string;
  time_limit_ms: number;
  memory_limit_kb: number;
}

export interface CandidateCodingQuestionDTO {
  question_id: string;
  title: string;
  prompt_markdown: string;
  difficulty: Difficulty;
  max_score: number;
  display_order: number;
  skill_tags: string[];
  constraints: string[];
  input_format?: string;
  output_format?: string;
  variants: QuestionVariantPublicDTO[];
  sample_test_cases: PublicTestCaseDTO[];
  hidden_test_case_count: number;
}

export interface CandidateInvitationSummaryDTO {
  campaign_title: string;
  organisation_name: string;
  candidate_display_name: string;
  masked_email: string;
  assessment_type: AssessmentType;
  configuration: AssessmentConfiguration;
  coding_question_count: number;
  psychometric_item_count: number;
  expires_at: string;
  status: string;
  support_email: string;
}

export interface CandidateDraftStateDTO {
  question_id: string;
  language: AllowedLanguage;
  source_code: string;
  marked_for_review: boolean;
  updated_at: string;
}

export interface CandidateSubmissionSummaryDTO {
  submission_id: string;
  question_id: string;
  language: AllowedLanguage;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'SYSTEM_ERROR';
  passed_cases: number;
  total_cases: number;
  hidden_case_count: number;
  compile_error?: string;
  runtime_error?: string;
  sample_results?: Array<{
    test_case_id: string;
    verdict: 'PASSED' | 'WRONG_ANSWER' | 'TLE' | 'MLE' | 'RUNTIME_ERROR' | 'COMPILE_ERROR';
    actual_output: string;
    stderr: string;
    execution_time_ms: number;
  }>;
  submitted_at: string;
}

export interface PsychometricItemDTO {
  item_code: string;
  dimension_code: DimensionCode;
  item_type: 'LIKERT_5' | 'FORCED_CHOICE';
  prompt: string;
  statement_a?: string;
  statement_b?: string;
  display_order: number;
}

export interface CandidateSessionStartDTO {
  session_id: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'TIMED_OUT';
  assessment_type: AssessmentType;
  configuration: AssessmentConfiguration;
  started_at: string;
  coding_deadline_at: string | null;
  server_time: string;
  coding_questions: CandidateCodingQuestionDTO[];
  psychometric_items: PsychometricItemDTO[];
  saved_drafts: CandidateDraftStateDTO[];
  saved_submissions: CandidateSubmissionSummaryDTO[];
  saved_psychometric_responses: Array<{
    item_code: string;
    dimension_code: DimensionCode;
    response_value: string;
  }>;
}

export interface CandidateCompletionReceiptDTO {
  receipt_id: string;
  session_id: string;
  campaign_title: string;
  organisation_name: string;
  submitted_at: string;
  submission_reason: 'CANDIDATE_SUBMIT' | 'TIMER_EXPIRED';
  coding_questions_submitted: number;
  coding_questions_total: number;
  psychometric_items_answered: number;
  psychometric_items_total: number;
}
