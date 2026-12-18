import crypto from 'node:crypto';
import mongoose, { Schema, model, models } from 'mongoose';
import { tenantIsolationPlugin } from './tenantContext';

const timestampsOpts = {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
};

// 1. Organisation (Root Tenant)
const organisationSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    name: { type: String, required: true, minlength: 2, maxlength: 150 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    industry: { type: String, default: 'Technology' },
    plan_tier: { type: String, enum: ['FREE', 'STARTER', 'ENTERPRISE'], default: 'STARTER' },
    data_retention_days: { type: Number, min: 30, max: 1825, default: 180 },
    support_email: { type: String, default: 'support@welhire.local' },
    smtp_settings: { type: Schema.Types.Mixed, default: null },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'ARCHIVED'], default: 'ACTIVE' },
  },
  timestampsOpts
);

// 2. AssessmentCampaign
const campaignSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    created_by: { type: String, required: true },
    title: { type: String, required: true, minlength: 3, maxlength: 180 },
    job_title: { type: String, default: '' },
    department: { type: String, default: 'Engineering' },
    target_seniority: {
      type: String,
      enum: ['INTERN', 'JUNIOR', 'MID', 'SENIOR', 'STAFF'],
      default: 'SENIOR',
    },
    assessment_types: {
      type: String,
      enum: ['CODING', 'PSYCHOMETRIC', 'COMBINED'],
      default: 'COMBINED',
    },
    duration_minutes: { type: Number, default: 45 },
    candidate_instructions: { type: String, default: '' },
    min_experience_years: { type: Number, default: 0 },
    max_experience_years: { type: Number, default: 10 },
    external_campaign_id: { type: String, default: null },
    status: {
      type: String,
      enum: [
        'DRAFT',
        'PROCESSING',
        'READY',
        'SCHEDULED',
        'ACTIVE',
        'PAUSED',
        'COMPLETED',
        'CLOSED',
        'ARCHIVED',
      ],
      default: 'ACTIVE',
    },
    scheduled_start_at: { type: Date },
    scheduled_end_at: { type: Date },
    timezone: { type: String, default: 'UTC' },
    skill_tags_index: { type: [String], default: [] },
  },
  timestampsOpts
);
campaignSchema.plugin(tenantIsolationPlugin);
campaignSchema.index({ organisation_id: 1, external_campaign_id: 1 });

// 3. Assessment (contains embedded AssessmentConfiguration)
const assessmentConfigSchema = new Schema(
  {
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'HARD', 'MIXED'], required: true },
    coding_duration_minutes: { type: Number, min: 0, max: 240, required: true },
    psychometric_soft_minutes: { type: Number, min: 0, max: 90, default: 15 },
    allowed_languages: { type: [String], required: true },
    enable_camera_proctoring: { type: Boolean, default: false },
    enable_mic_check: { type: Boolean, default: false },
    enable_screen_share: { type: Boolean, default: false },
    enable_tab_monitoring: { type: Boolean, default: true },
    max_tab_switches_warning: { type: Number, default: 3 },
    pass_threshold_pct: { type: Number, default: 60 },
    auto_submit_on_expiry: { type: Boolean, default: true },
    allow_question_flagging: { type: Boolean, default: true },
  },
  { _id: false }
);

const assessmentSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    campaign_id: { type: String, required: true },
    assessment_type: {
      type: String,
      enum: ['CODING', 'PSYCHOMETRIC', 'COMBINED'],
      required: true,
    },
    title: { type: String, required: true },
    status: { type: String, enum: ['DRAFT', 'READY', 'LOCKED'], default: 'READY' },
    is_locked: { type: Boolean, default: false },
    version: { type: Number, default: 1 },
    approved_at: { type: Date, default: null },
    approved_by: { type: String, default: null },
    configuration: { type: assessmentConfigSchema, required: true },
    coding_config: { type: Schema.Types.Mixed, default: null },
    psychometric_config: { type: Schema.Types.Mixed, default: null },
  },
  timestampsOpts
);
assessmentSchema.plugin(tenantIsolationPlugin);
assessmentSchema.index({ organisation_id: 1, campaign_id: 1 }, { unique: true });

// 4. Question (embeds QuestionVariant[] & TestCase[])
const questionVariantSchema = new Schema(
  {
    variant_id: { type: String, default: () => crypto.randomUUID() },
    language: { type: String, enum: ['typescript', 'python', 'java', 'go', 'cpp'], required: true },
    starter_code: { type: String, required: true },
    driver_code: { type: String, default: '' },
    reference_solution: { type: String, default: '' },
    time_limit_ms: { type: Number, default: 2000 },
    memory_limit_kb: { type: Number, default: 262144 },
  },
  { _id: false }
);

const testCaseSchema = new Schema(
  {
    test_case_id: { type: String, default: () => crypto.randomUUID() },
    input_data: { type: String, required: true },
    expected_output: { type: String, required: true },
    is_hidden: { type: Boolean, default: true },
    case_category: {
      type: String,
      enum: ['PUBLIC', 'HIDDEN', 'EDGE', 'BOUNDARY', 'PERFORMANCE'],
      default: 'HIDDEN',
    },
    weight: { type: Number, min: 1, default: 1 },
    explanation: { type: String, default: '' },
    display_order: { type: Number, default: 0 },
  },
  { _id: false }
);

const questionSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    assessment_id: { type: String, required: true },
    blueprint_id: { type: String, default: null },
    variant_group: { type: String, default: 'A' },
    category: { type: String, enum: ['CODING', 'PSYCHOMETRIC'], default: 'CODING' },
    question_type: {
      type: String,
      enum: ['ALGORITHM', 'DEBUGGING', 'LIKERT_5', 'FORCED_CHOICE'],
      default: 'ALGORITHM',
    },
    title: { type: String, required: true },
    prompt_markdown: { type: String, required: true },
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'HARD', 'MIXED'], default: 'MEDIUM' },
    max_score: { type: Number, default: 50 },
    display_order: { type: Number, default: 1 },
    skill_tags: { type: [String], default: [] },
    constraints: { type: [String], default: [] },
    input_format: { type: String, default: '' },
    output_format: { type: String, default: '' },
    example_explanation: { type: String, default: '' },
    expected_complexity: { type: String, default: 'O(n) time, O(n) space' },
    evaluation_criteria: { type: [String], default: [] },
    rubric: { type: Schema.Types.Mixed, default: null },
    reference_validated: { type: Boolean, default: false },
    reference_validation_summary: { type: Schema.Types.Mixed, default: null },
    status: { type: String, enum: ['DRAFT', 'APPROVED', 'ARCHIVED'], default: 'APPROVED' },
    variants: { type: [questionVariantSchema], default: [] },
    test_cases: { type: [testCaseSchema], default: [] },
  },
  timestampsOpts
);
questionSchema.plugin(tenantIsolationPlugin);
questionSchema.index({ organisation_id: 1, assessment_id: 1, display_order: 1 });

// 5. Candidate
const candidateSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    candidate_number: { type: String, default: '' },
    email_lower: { type: String, required: true, lowercase: true },
    full_name: { type: String, required: true },
    full_name_lower: { type: String, required: true, lowercase: true },
    years_of_experience: { type: Number, default: 0 },
    phone: { type: String, default: '' },
    external_candidate_id: { type: String, default: null },
  },
  timestampsOpts
);
candidateSchema.plugin(tenantIsolationPlugin);
candidateSchema.index({ organisation_id: 1, email_lower: 1 }, { unique: true });

// 6. CampaignCandidate
const campaignCandidateSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    campaign_id: { type: String, required: true },
    candidate_id: { type: String, required: true },
    invite_token_hash: { type: String, required: true, unique: true },
    invite_token_preview: { type: String, default: '' },
    invite_sent_at: { type: Date, default: () => new Date() },
    reminder_sent_at: { type: Date, default: null },
    cancelled_at: { type: Date, default: null },
    expires_at: { type: Date, required: true },
    assigned_assessment_type: {
      type: String,
      enum: ['CODING', 'PSYCHOMETRIC', 'COMBINED'],
      default: 'COMBINED',
    },
    assigned_question_ids: { type: [String], default: [] },
    status: {
      type: String,
      enum: [
        'PENDING',
        'INVITED',
        'EMAIL_VERIFIED',
        'OTP_VERIFIED',
        'READY',
        'IN_PROGRESS',
        'SUBMITTED',
        'EVALUATING',
        'COMPLETED',
        'EXPIRED',
        'REPORT_READY',
        'REVOKED',
        'CANCELLED',
      ],
      default: 'INVITED',
    },
  },
  timestampsOpts
);
campaignCandidateSchema.plugin(tenantIsolationPlugin);
campaignCandidateSchema.index(
  { organisation_id: 1, campaign_id: 1, candidate_id: 1 },
  { unique: true }
);

// 7. AssessmentSession
const assessmentSessionSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    campaign_candidate_id: { type: String, required: true },
    assessment_id: { type: String, required: true },
    active_jti: { type: String, default: null },
    consent_accepted_at: { type: Date, default: null },
    consent_scopes: { type: Schema.Types.Mixed, default: null },
    readiness_checks: { type: Schema.Types.Mixed, default: null },
    device_info: { type: Schema.Types.Mixed, default: null },
    started_at: { type: Date, default: null },
    coding_deadline_at: { type: Date, default: null },
    submitted_at: { type: Date, default: null },
    submission_reason: { type: String, enum: ['CANDIDATE_SUBMIT', 'TIMER_EXPIRED'], default: null },
    status: {
      type: String,
      enum: ['NOT_STARTED', 'READY', 'IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT', 'TERMINATED'],
      default: 'NOT_STARTED',
    },
    ip_address: { type: String, default: '' },
    user_agent: { type: String, default: '' },
  },
  timestampsOpts
);
assessmentSessionSchema.plugin(tenantIsolationPlugin);
assessmentSessionSchema.index({ organisation_id: 1, campaign_candidate_id: 1 }, { unique: true });

// 8. CodingSubmission
const codingSubmissionSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    question_id: { type: String, required: true },
    language: { type: String, required: true },
    source_code: { type: String, required: true },
    marked_for_review: { type: Boolean, default: false },
    is_final: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['DRAFT', 'QUEUED', 'RUNNING', 'COMPLETED', 'SYSTEM_ERROR'],
      default: 'DRAFT',
    },
    passed_cases: { type: Number, default: 0 },
    total_cases: { type: Number, default: 0 },
    score_awarded: { type: Number, default: 0 },
    max_score: { type: Number, default: 0 },
    compile_error: { type: String, default: '' },
    runtime_error: { type: String, default: '' },
    submitted_at: { type: Date, default: () => new Date() },
  },
  timestampsOpts
);
codingSubmissionSchema.plugin(tenantIsolationPlugin);
codingSubmissionSchema.index({ organisation_id: 1, session_id: 1, question_id: 1, is_final: 1 });

// 9. CodeExecution
const codeExecutionSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    submission_id: { type: String, required: true },
    test_case_id: { type: String, required: true },
    is_hidden: { type: Boolean, default: true },
    verdict: {
      type: String,
      enum: ['PASSED', 'WRONG_ANSWER', 'TLE', 'MLE', 'RUNTIME_ERROR', 'COMPILE_ERROR'],
      required: true,
    },
    stdout: { type: String, default: '' },
    stderr: { type: String, default: '' },
    execution_time_ms: { type: Number, default: 0 },
    memory_used_kb: { type: Number, default: 0 },
  },
  timestampsOpts
);
codeExecutionSchema.plugin(tenantIsolationPlugin);
codeExecutionSchema.index({ organisation_id: 1, submission_id: 1 });

// 10. PsychometricResponse
const psychometricResponseSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    item_code: { type: String, required: true },
    dimension_code: {
      type: String,
      enum: ['DOM', 'EXT', 'PAT', 'FRM', 'DEC', 'ADP', 'LED', 'COL'],
      required: true,
    },
    response_value: { type: String, required: true },
    latency_ms: { type: Number, default: 0 },
    answered_at: { type: Date, default: () => new Date() },
  },
  timestampsOpts
);
psychometricResponseSchema.plugin(tenantIsolationPlugin);
psychometricResponseSchema.index(
  { organisation_id: 1, session_id: 1, item_code: 1 },
  { unique: true }
);

// 11. PsychometricResult
const psychometricResultSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    evaluation: { type: Schema.Types.Mixed, required: true },
    disclaimer_version: { type: String, default: 'WBPI-v1' },
    computed_at: { type: Date, default: () => new Date() },
  },
  timestampsOpts
);
psychometricResultSchema.plugin(tenantIsolationPlugin);
psychometricResultSchema.index({ organisation_id: 1, session_id: 1 }, { unique: true });

// 12. ProctoringEvent
const proctoringEventSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    event_type: { type: String, required: true },
    severity: { type: String, enum: ['INFO', 'LOW', 'MEDIUM', 'HIGH'], default: 'INFO' },
    payload: { type: Schema.Types.Mixed, default: {} },
    occurred_at: { type: Date, default: () => new Date() },
    reviewed: { type: Boolean, default: false },
    reviewer_resolution: {
      type: String,
      enum: ['PENDING', 'DISMISSED', 'NOTED', 'ESCALATED'],
      default: 'PENDING',
    },
  },
  timestampsOpts
);
proctoringEventSchema.plugin(tenantIsolationPlugin);
proctoringEventSchema.index({ organisation_id: 1, session_id: 1, occurred_at: 1 });

// 13. AssessmentReport
const assessmentReportSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    campaign_candidate_id: { type: String, required: true },
    session_id: { type: String, required: true },
    external_candidate_id: { type: String, default: null },
    coding_score_pct: { type: Number, default: null },
    coding_breakdown: { type: Schema.Types.Mixed, default: null },
    psychometric_profile: { type: Schema.Types.Mixed, default: null },
    proctoring_summary: { type: Schema.Types.Mixed, required: true },
    reviewer_notes: { type: String, default: '' },
    shortlist_status: {
      type: String,
      enum: ['UNREVIEWED', 'SHORTLISTED', 'HOLD', 'REJECTED'],
      default: 'UNREVIEWED',
    },
    generated_at: { type: Date, default: () => new Date() },
  },
  timestampsOpts
);
assessmentReportSchema.plugin(tenantIsolationPlugin);
assessmentReportSchema.index({ organisation_id: 1, campaign_candidate_id: 1 }, { unique: true });

// 14. WebhookEndpoint, WebhookEvent, WebhookDelivery
const webhookEndpointSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    url: { type: String, required: true },
    description: { type: String, default: '' },
    subscribed_events: { type: [String], default: [] },
    event_version: { type: String, default: '2026-12-01' },
    signing_secret: { type: String, required: true },
    is_active: { type: Boolean, default: true },
    failure_count: { type: Number, default: 0 },
  },
  timestampsOpts
);
webhookEndpointSchema.plugin(tenantIsolationPlugin);

const webhookEventSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    event_type: { type: String, required: true },
    event_version: { type: String, default: '2026-12-01' },
    aggregate_id: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
  },
  timestampsOpts
);
webhookEventSchema.plugin(tenantIsolationPlugin);

const webhookDeliverySchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    webhook_event_id: { type: String, required: true },
    webhook_endpoint_id: { type: String, required: true },
    attempt_number: { type: Number, default: 1 },
    max_attempts: { type: Number, default: 4 },
    status: {
      type: String,
      enum: ['PENDING', 'DELIVERED', 'RETRYING', 'DEAD_LETTER'],
      default: 'PENDING',
    },
    http_status: { type: Number, default: null },
    response_body_excerpt: { type: String, default: '' },
    latency_ms: { type: Number, default: 0 },
    next_retry_at: { type: Date, default: null },
    manual_retry_count: { type: Number, default: 0 },
    delivered_at: { type: Date, default: null },
  },
  timestampsOpts
);
webhookDeliverySchema.plugin(tenantIsolationPlugin);

// 16. User, ApiKey, JobDescription, BackgroundJob
const userSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    role: {
      type: String,
      enum: ['PLATFORM_SUPER_ADMIN', 'ORG_ADMIN', 'RECRUITER', 'HIRING_MANAGER'],
      default: 'RECRUITER',
    },
    email_lower: { type: String, required: true, lowercase: true },
    full_name: { type: String, required: true },
    password_hash: { type: String, required: true },
    status: { type: String, enum: ['INVITED', 'ACTIVE', 'DISABLED'], default: 'ACTIVE' },
    last_login_at: { type: Date, default: null },
  },
  timestampsOpts
);
userSchema.plugin(tenantIsolationPlugin);
userSchema.index({ organisation_id: 1, email_lower: 1 }, { unique: true });

const apiKeySchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    created_by: { type: String, required: true },
    name: { type: String, required: true },
    key_prefix: { type: String, required: true },
    key_hash: { type: String, required: true, unique: true },
    scopes: { type: [String], default: [] },
    status: { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' },
    expires_at: { type: Date, default: null },
    last_used_at: { type: Date, default: null },
  },
  timestampsOpts
);
apiKeySchema.plugin(tenantIsolationPlugin);

const extractedSkillSubSchema = new Schema(
  {
    skill_id: { type: String, default: () => crypto.randomUUID() },
    name: { type: String, required: true },
    category: { type: String, default: 'TECHNICAL' },
    importance: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], default: 'HIGH' },
    proficiency: {
      type: String,
      enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'],
      default: 'INTERMEDIATE',
    },
    required: { type: Boolean, default: true },
    weightage: { type: Number, default: 10 },
    evidence: { type: String, default: '' },
    confidence: { type: Number, default: 0.9 },
    source: { type: String, enum: ['AI_EXTRACTED', 'MANUAL'], default: 'AI_EXTRACTED' },
    is_selected: { type: Boolean, default: true },
  },
  { _id: false }
);

const jobDescriptionSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    campaign_id: { type: String, required: true },
    source_type: { type: String, enum: ['MANUAL', 'PDF', 'DOCX', 'TXT'], default: 'MANUAL' },
    file_name: { type: String, default: '' },
    file_size_bytes: { type: Number, default: 0 },
    raw_text: { type: String, required: true },
    parsed_summary: { type: Schema.Types.Mixed, default: null },
    skills: { type: [extractedSkillSubSchema], default: [] },
    extraction_status: {
      type: String,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PENDING',
    },
    extraction_provider: { type: String, default: '' },
  },
  timestampsOpts
);
jobDescriptionSchema.plugin(tenantIsolationPlugin);
jobDescriptionSchema.index({ organisation_id: 1, campaign_id: 1 }, { unique: true });

const backgroundJobSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    job_type: {
      type: String,
      enum: [
        'JD_EXTRACTION',
        'QUESTION_GENERATION',
        'TEST_CASE_VALIDATION',
        'CANDIDATE_INVITATIONS',
        'REPORT_GENERATION',
        'WEBHOOK_DELIVERY',
      ],
      required: true,
    },
    resource_id: { type: String, required: true },
    status: {
      type: String,
      enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'QUEUED',
    },
    attempt: { type: Number, default: 0 },
    max_attempts: { type: Number, default: 3 },
    payload: { type: Schema.Types.Mixed, default: {} },
    result: { type: Schema.Types.Mixed, default: null },
    error_message: { type: String, default: '' },
    started_at: { type: Date, default: null },
    completed_at: { type: Date, default: null },
  },
  timestampsOpts
);
backgroundJobSchema.plugin(tenantIsolationPlugin);
backgroundJobSchema.index({ organisation_id: 1, created_at: -1 });

// 15. IdempotencyKey & AuditLog
const idempotencyKeySchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    idempotency_key: { type: String, required: true },
    request_hash: { type: String, required: true },
    response_status: { type: Number, required: true },
    response_body: { type: Schema.Types.Mixed, required: true },
    expires_at: { type: Date, required: true },
  },
  timestampsOpts
);
idempotencyKeySchema.plugin(tenantIsolationPlugin);
idempotencyKeySchema.index({ organisation_id: 1, idempotency_key: 1 }, { unique: true });
idempotencyKeySchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

const auditLogSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    actor_type: { type: String, required: true },
    actor_id: { type: String, required: true },
    action: { type: String, required: true },
    resource_type: { type: String, required: true },
    resource_id: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ip_address: { type: String, default: '' },
  },
  timestampsOpts
);
auditLogSchema.plugin(tenantIsolationPlugin);

const sessionRecordingSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    campaign_candidate_id: { type: String, required: true },
    stream_type: {
      type: String,
      enum: ['SCREEN_MIC', 'CAMERA_MIC', 'AUDIO'],
      required: true,
    },
    mime_type: { type: String, default: 'video/webm' },
    storage_provider: {
      type: String,
      enum: ['azure-blob', 'local-blob-store'],
      default: 'local-blob-store',
    },
    blob_path: { type: String, required: true },
    size_bytes: { type: Number, default: 0 },
    duration_seconds: { type: Number, default: 0 },
    chunk_count: { type: Number, default: 1 },
  },
  timestampsOpts
);
sessionRecordingSchema.plugin(tenantIsolationPlugin);
sessionRecordingSchema.index({ organisation_id: 1, session_id: 1, stream_type: 1 }, { unique: true });

const thinkAloudTranscriptSchema = new Schema(
  {
    _id: { type: String, default: () => crypto.randomUUID() },
    session_id: { type: String, required: true },
    question_id: { type: String, default: null },
    text: { type: String, required: true },
    duration_seconds: { type: Number, default: 0 },
    recorded_at: { type: Date, default: () => new Date() },
  },
  timestampsOpts
);
thinkAloudTranscriptSchema.plugin(tenantIsolationPlugin);
thinkAloudTranscriptSchema.index({ organisation_id: 1, session_id: 1, recorded_at: 1 });

const predefinedSkillSchema = new Schema(
  {
    _id: { type: String },
    name: { type: String, required: true, unique: true },
    category: { type: String, required: true },
    default_importance: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], default: 'HIGH' },
    default_proficiency: {
      type: String,
      enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'],
      default: 'INTERMEDIATE',
    },
    default_weightage: { type: Number, default: 10 },
  },
  timestampsOpts
);

function defineModel(
  name: string,
  schema: Schema,
  collection: string
): mongoose.Model<Record<string, any> & { _id: string }> {
  return (
    (models[name] as mongoose.Model<Record<string, any> & { _id: string }> | undefined) ??
    model<Record<string, any> & { _id: string }>(name, schema, collection)
  );
}

export const OrganisationModel = defineModel('Organisation', organisationSchema, 'organisations');
export const AssessmentCampaignModel = defineModel(
  'AssessmentCampaign',
  campaignSchema,
  'assessment_campaigns'
);
export const AssessmentModel = defineModel('Assessment', assessmentSchema, 'assessments');
export const QuestionModel = defineModel('Question', questionSchema, 'questions');
export const CandidateModel = defineModel('Candidate', candidateSchema, 'candidates');
export const CampaignCandidateModel = defineModel(
  'CampaignCandidate',
  campaignCandidateSchema,
  'campaign_candidates'
);
export const AssessmentSessionModel = defineModel(
  'AssessmentSession',
  assessmentSessionSchema,
  'assessment_sessions'
);
export const CodingSubmissionModel = defineModel(
  'CodingSubmission',
  codingSubmissionSchema,
  'coding_submissions'
);
export const CodeExecutionModel = defineModel(
  'CodeExecution',
  codeExecutionSchema,
  'code_executions'
);
export const PsychometricResponseModel = defineModel(
  'PsychometricResponse',
  psychometricResponseSchema,
  'psychometric_responses'
);
export const PsychometricResultModel = defineModel(
  'PsychometricResult',
  psychometricResultSchema,
  'psychometric_results'
);
export const ProctoringEventModel = defineModel(
  'ProctoringEvent',
  proctoringEventSchema,
  'proctoring_events'
);
export const AssessmentReportModel = defineModel(
  'AssessmentReport',
  assessmentReportSchema,
  'assessment_reports'
);
export const WebhookEndpointModel = defineModel(
  'WebhookEndpoint',
  webhookEndpointSchema,
  'webhook_endpoints'
);
export const WebhookEventModel = defineModel('WebhookEvent', webhookEventSchema, 'webhook_events');
export const WebhookDeliveryModel = defineModel(
  'WebhookDelivery',
  webhookDeliverySchema,
  'webhook_deliveries'
);
export const IdempotencyKeyModel = defineModel(
  'IdempotencyKey',
  idempotencyKeySchema,
  'idempotency_keys'
);
export const AuditLogModel = defineModel('AuditLog', auditLogSchema, 'audit_logs');
export const UserModel = defineModel('User', userSchema, 'users');
export const ApiKeyModel = defineModel('ApiKey', apiKeySchema, 'api_keys');
export const JobDescriptionModel = defineModel(
  'JobDescription',
  jobDescriptionSchema,
  'job_descriptions'
);
export const BackgroundJobModel = defineModel(
  'BackgroundJob',
  backgroundJobSchema,
  'background_jobs'
);
export const PredefinedSkillModel = defineModel(
  'PredefinedSkill',
  predefinedSkillSchema,
  'predefined_skills'
);
export const SessionRecordingModel = defineModel(
  'SessionRecording',
  sessionRecordingSchema,
  'session_recordings'
);
export const ThinkAloudTranscriptModel = defineModel(
  'ThinkAloudTranscript',
  thinkAloudTranscriptSchema,
  'think_aloud_transcripts'
);

// Note: NoSQL $-operator injection is blocked at HTTP boundaries by assertNoUnsafeKeys() + Zod .strict();
// keeping global sanitizeFilter disabled preserves internal server $in / $match queries.
