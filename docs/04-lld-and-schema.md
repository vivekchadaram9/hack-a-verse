# 04 — Low-Level Design (LLD), MongoDB Atlas Schema & Engineering Standards

> **Database**: **MongoDB 7/8 on MongoDB Atlas** (Replica Set + Atlas Search) + **Mongoose 8 ODM**  
> **ID Strategy**: Every collection uses UUIDv4 string `_id` (or `id` alias) generated via `crypto.randomUUID()` so OpenAPI UUID contracts (`docs/openapi.yaml`) and external ATS IDs stay uniform across backend, frontend, and webhooks without ObjectId leakage.

---

## 1. Document Modeling & Entity-Relationship Diagram (Mermaid)

### Embedded vs. Referenced Boundary Rule (16MB BSON Safety)
- **Embedded Subdocuments (Bounded)**:
  - `ExtractedSkill` tree (including nested `sub_skills[]`) embedded inside `job_descriptions.skills[]` (and mirrored as indexed tag arrays for campaign filtering).
  - `AssessmentConfiguration` embedded inside `assessments.configuration`.
  - `QuestionVariant[]` (per language) and `TestCase[]` embedded inside `questions` (bounded: ~5 languages, ~10–25 test cases). *Security projection strictly excludes `test_cases` where `is_hidden: true` and `variants.reference_solution` for Candidates.*
  - `coding_breakdown` and `psychometric_profile` nested inside `assessment_reports`.
- **Referenced Top-Level Collections (Unbounded / High-Write)**:
  - `candidates`, `campaign_candidates`, `assessment_sessions`, `coding_submissions`, `code_executions`, `psychometric_responses`, `proctoring_events`, `webhook_events`, `webhook_deliveries`, `audit_logs`.

```mermaid
erDiagram
    Organisation ||--o{ User : "employs"
    Organisation ||--o{ ApiKey : "owns"
    Organisation ||--o{ AssessmentCampaign : "owns"
    Organisation ||--o{ Candidate : "owns"
    Organisation ||--o{ WebhookEndpoint : "configures"
    Organisation ||--o{ AuditLog : "records"

    Role ||--o{ User : "assigned to"
    Role ||--o{ RolePermission : "grants"
    Permission ||--o{ RolePermission : "mapped"

    AssessmentCampaign ||--o| JobDescription : "has"
    JobDescription ||--|{ ExtractedSkill : "embeds nested skills[]"
    AssessmentCampaign ||--o| Assessment : "contains"
    Assessment ||--|| AssessmentConfiguration : "embeds config"
    Assessment ||--o{ Question : "includes"
    Question ||--|{ QuestionVariant : "embeds variants[]"
    Question ||--|{ TestCase : "embeds test_cases[]"

    AssessmentCampaign ||--o{ CampaignCandidate : "enrolls"
    Candidate ||--o{ CampaignCandidate : "invited to"
    CampaignCandidate ||--o| AssessmentSession : "takes"

    AssessmentSession ||--o{ CodingSubmission : "produces"
    CodingSubmission ||--o{ CodeExecution : "runs"
    AssessmentSession ||--o{ PsychometricResponse : "records"
    AssessmentSession ||--o| PsychometricResult : "scores"
    AssessmentSession ||--o{ ProctoringEvent : "logs"
    AssessmentSession ||--o| AssessmentReport : "generates"

    WebhookEndpoint ||--o{ WebhookDelivery : "receives"
    WebhookEvent ||--o{ WebhookDelivery : "dispatched via"
```

---

## 2. Core Entities Specification (26 Entities on MongoDB Atlas)

Every tenant-owned collection enforces `organisation_id: String (UUID, required, immutable)` and `{ timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }`.

### 2.1 Identity & Multi-Tenancy
1. **`Organisation`** (`organisations`)
   - *Tenant Ownership*: Root tenant entity.
   - *Fields*: `_id` (`String UUID`), `name` (`String`, 2–150), `slug` (`String`, unique lowercase), `industry` (`String`), `plan_tier` (`FREE | STARTER | ENTERPRISE`), `data_retention_days` (`Int`, 30–1825, default 180), `status` (`ACTIVE | SUSPENDED | ARCHIVED`).
   - *Indexes*: `{ slug: 1 } (unique)`.
2. **`Role`** (`roles`)
   - *Tenant Ownership*: `organisation_id` (`String | null`; `null` for system roles).
   - *Fields*: `_id`, `organisation_id`, `code` (`PLATFORM_SUPER_ADMIN | ORG_ADMIN | RECRUITER | HIRING_MANAGER | CANDIDATE | API_CONSUMER`), `name`, `is_system` (`Boolean`), `permission_codes` (`String[]` embedded denormalized cache + `RolePermission` mapping).
   - *Indexes*: `{ organisation_id: 1, code: 1 } (unique)`.
3. **`Permission`** (`permissions`) & **`RolePermission`** (`role_permissions`)
   - *Fields*: `Permission { _id, code (unique), description }`; `RolePermission { _id, role_id, permission_id }`.
4. **`User`** (`users`)
   - *Tenant Ownership*: `organisation_id` (`String | null` only for `PLATFORM_SUPER_ADMIN`).
   - *Fields*: `_id`, `organisation_id`, `role_id`, `email_lower` (`String`, normalized lowercase), `full_name`, `password_hash`, `status` (`INVITED | ACTIVE | DISABLED`), `last_login_at` (`Date`).
   - *Indexes*: `{ organisation_id: 1, email_lower: 1 } (unique)`, `{ organisation_id: 1, status: 1 }`.
5. **`ApiKey`** (`api_keys`)
   - *Tenant Ownership*: `organisation_id` (required).
   - *Fields*: `_id`, `organisation_id`, `created_by`, `name`, `key_prefix`, `key_hash` (`String`, SHA-256 hex, unique), `scopes` (`String[]`), `status` (`ACTIVE | REVOKED`), `expires_at` (`Date`), `last_used_at` (`Date`).
   - *Indexes*: `{ key_hash: 1 } (unique)`, `{ organisation_id: 1, status: 1 }`.

### 2.2 Campaigns, JD & Assessments
6. **`AssessmentCampaign`** (`assessment_campaigns`)
   - *Tenant Ownership*: `organisation_id` (required).
   - *Fields*: `_id`, `organisation_id`, `created_by`, `title`, `department`, `target_seniority` (`INTERN | JUNIOR | MID | SENIOR | STAFF`), `status` (`DRAFT | SCHEDULED | ACTIVE | PAUSED | CLOSED | ARCHIVED`), `scheduled_start_at` (`Date`), `scheduled_end_at` (`Date`), `timezone` (`String`, default `'UTC'`), `skill_tags_index` (`String[]` synced for fast filtering).
   - *Indexes*: `{ organisation_id: 1, status: 1, created_at: -1 }`, `{ organisation_id: 1, skill_tags_index: 1 }`.
7. **`JobDescription`** (`job_descriptions`)
   - *Tenant Ownership*: `organisation_id` (required).
   - *Fields*: `_id`, `organisation_id`, `campaign_id` (unique per org), `source_type` (`MANUAL | PDF | DOCX | TXT`), `storage_key`, `raw_text`, `parsed_summary` (`Object`: `{ role_title, min_years_exp, max_years_exp, responsibilities[], domain_context }`), `skills` (`ExtractedSkill[]` embedded), `extraction_status` (`PENDING | PROCESSING | COMPLETED | FAILED`).
   - *Indexes*: `{ organisation_id: 1, campaign_id: 1 } (unique)`.
8. **`ExtractedSkill`** *(Embedded Subdocument in `JobDescription.skills[]`)*
   - *Fields*: `skill_id` (`String UUID`), `name`, `category` (`LANGUAGE | FRAMEWORK | DSA | SYSTEM_DESIGN | TOOLING | BEHAVIOURAL`), `importance` (`MUST_HAVE | NICE_TO_HAVE`), `source` (`AI_EXTRACTED | MANUAL`), `confidence` (`Number`, 0–1), `is_selected` (`Boolean`), `sub_skills` (`Array<{ name, weight }>` — leverages MongoDB native nested objects!).
9. **`Assessment`** (`assessments`)
   - *Tenant Ownership*: `organisation_id` (required).
   - *Fields*: `_id`, `organisation_id`, `campaign_id` (unique), `assessment_type` (`CODING | PSYCHOMETRIC | COMBINED`), `title`, `status` (`DRAFT | READY | LOCKED`), `configuration` (`AssessmentConfiguration` embedded).
   - *Indexes*: `{ organisation_id: 1, campaign_id: 1 } (unique)`.
10. **`AssessmentConfiguration`** *(Embedded Subdocument in `Assessment.configuration`)*
    - *Fields*: `difficulty` (`EASY | MEDIUM | HARD | MIXED`), `coding_duration_minutes` (`Int`, 0–240), `psychometric_soft_minutes` (`Int`, 0–90), `allowed_languages` (`String[]`), `enable_camera_proctoring` (`Boolean`), `enable_mic_check` (`Boolean`), `enable_screen_share` (`Boolean`), `enable_tab_monitoring` (`Boolean`), `max_tab_switches_warning` (`Int`), `pass_threshold_pct` (`Int`, 0–100).
11. **`Question`** (`questions`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `assessment_id`, `category` (`CODING | PSYCHOMETRIC`), `question_type` (`ALGORITHM | DEBUGGING | LIKERT_5 | FORCED_CHOICE`), `title`, `prompt_markdown`, `difficulty`, `max_score`, `display_order`, `skill_tags` (`String[]`), `metadata` (`Object`), `status` (`DRAFT | APPROVED | ARCHIVED`), `variants` (`QuestionVariant[]` embedded), `test_cases` (`TestCase[]` embedded).
    - *Indexes*: `{ organisation_id: 1, assessment_id: 1, display_order: 1 }`.
12. **`QuestionVariant`** *(Embedded Subdocument in `Question.variants[]`)*
    - *Fields*: `variant_id`, `language` (`typescript | python | java | go | cpp`), `starter_code`, `driver_code`, `reference_solution` *(never projected to candidates)*, `time_limit_ms` (default 2000), `memory_limit_kb` (default 262144).
13. **`TestCase`** *(Embedded Subdocument in `Question.test_cases[]`)*
    - *Fields*: `test_case_id`, `input_data`, `expected_output`, `is_hidden` (`Boolean`, default `true`), `weight` (`Int`, >= 1), `explanation`, `display_order`.
    - *Security Invariant*: Candidate projection strips all `test_cases` where `is_hidden === true` and strips `variants.reference_solution`.

### 2.3 Candidates, Sessions, Execution & Psychometrics
14. **`Candidate`** (`candidates`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `email_lower`, `full_name`, `full_name_lower`, `phone`, `external_candidate_id`, `metadata` (`Object`).
    - *Indexes*: `{ organisation_id: 1, email_lower: 1 } (unique)`, `{ organisation_id: 1, external_candidate_id: 1 }`, plus **Atlas Search index** (`candidates_search`).
15. **`CampaignCandidate`** (`campaign_candidates`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `campaign_id`, `candidate_id`, `invite_token_hash` (`String`, SHA-256 unique), `invite_sent_at` (`Date`), `expires_at` (`Date`), `status` (`PENDING | INVITED | OTP_VERIFIED | IN_PROGRESS | SUBMITTED | EXPIRED | REPORT_READY | REVOKED`).
    - *Indexes*: `{ invite_token_hash: 1 } (unique)`, `{ organisation_id: 1, campaign_id: 1, candidate_id: 1 } (unique)`, `{ organisation_id: 1, status: 1 }`.
16. **`AssessmentSession`** (`assessment_sessions`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `campaign_candidate_id` (unique), `assessment_id`, `consent_accepted_at` (`Date`), `readiness_checks` (`Object`), `device_info` (`Object`), `started_at` (`Date`), `coding_deadline_at` (`Date`), `submitted_at` (`Date`), `status` (`NOT_STARTED | READY | IN_PROGRESS | SUBMITTED | TIMED_OUT | TERMINATED`), `ip_address`, `user_agent`.
    - *Indexes*: `{ organisation_id: 1, campaign_candidate_id: 1 } (unique)`, `{ organisation_id: 1, status: 1 }`.
17. **`CodingSubmission`** (`coding_submissions`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `session_id`, `question_id`, `language`, `source_code`, `is_final` (`Boolean`), `status` (`DRAFT | QUEUED | RUNNING | COMPLETED | SYSTEM_ERROR`), `passed_cases` (`Int`), `total_cases` (`Int`), `score_awarded` (`Number`), `max_score` (`Number`), `submitted_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, session_id: 1, question_id: 1, is_final: 1 }`.
18. **`CodeExecution`** (`code_executions`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `submission_id`, `test_case_id`, `verdict` (`PASSED | WRONG_ANSWER | TLE | MLE | RUNTIME_ERROR | COMPILE_ERROR`), `stdout`, `stderr`, `execution_time_ms`, `memory_used_kb`.
    - *Indexes*: `{ organisation_id: 1, submission_id: 1 }`.
19. **`PsychometricResponse`** (`psychometric_responses`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `session_id`, `item_code`, `dimension_code` (`DOM | EXT | PAT | FRM | DEC | ADP | LED | COL`), `response_value`, `latency_ms`, `answered_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, session_id: 1, item_code: 1 } (unique)`.
20. **`PsychometricResult`** (`psychometric_results`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `session_id` (unique), `dimension_scores` (`Object`), `dimension_bands` (`Object`), `narrative_summary` (`Object`), `disclaimer_version` (`'WBPI-v1'`), `computed_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, session_id: 1 } (unique)`.
21. **`ProctoringEvent`** (`proctoring_events`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `session_id`, `event_type` (`TAB_SWITCH | WINDOW_BLUR | FULLSCREEN_EXIT | PASTE_BURST | SCREEN_SHARE_ENDED | CAMERA_LOST | SNAPSHOT_CAPTURED`), `severity` (`INFO | LOW | MEDIUM | HIGH`), `payload` (`Object`), `occurred_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, session_id: 1, occurred_at: 1 }`.
22. **`AssessmentReport`** (`assessment_reports`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `campaign_candidate_id` (unique), `session_id` (unique), `coding_score_pct` (`Number | null`), `coding_breakdown` (`Object | null`), `psychometric_profile` (`Object | null`), `proctoring_summary` (`Object`), `reviewer_notes`, `shortlist_status` (`UNREVIEWED | SHORTLISTED | HOLD | REJECTED`), `generated_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, campaign_candidate_id: 1 } (unique)`, `{ organisation_id: 1, generated_at: -1 }`.

### 2.4 Webhooks, Idempotency & Audit
23. **`WebhookEndpoint`** (`webhook_endpoints`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `url`, `description`, `subscribed_events` (`String[]`), `signing_secret_encrypted`, `is_active` (`Boolean`), `failure_count` (`Int`).
    - *Indexes*: `{ organisation_id: 1, is_active: 1 }`.
24. **`WebhookEvent`** (`webhook_events` — Transactional Outbox)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `event_type`, `aggregate_id`, `payload` (`Object`), `created_at` (`Date`).
    - *Indexes*: `{ organisation_id: 1, created_at: -1 }`.
25. **`WebhookDelivery`** (`webhook_deliveries`)
    - *Tenant Ownership*: `organisation_id` (required).
    - *Fields*: `_id`, `organisation_id`, `webhook_event_id`, `webhook_endpoint_id`, `attempt_number`, `status` (`PENDING | DELIVERED | RETRYING | DEAD_LETTER`), `http_status`, `response_body_excerpt`, `latency_ms`, `next_retry_at` (`Date`), `delivered_at` (`Date`).
    - *Indexes*: `{ status: 1, next_retry_at: 1 }`, `{ organisation_id: 1, webhook_event_id: 1 }`.
26. **`IdempotencyKey`** (`idempotency_keys`) & **`AuditLog`** (`audit_logs`)
    - `IdempotencyKey { _id, organisation_id, idempotency_key, request_hash, response_status, response_body, expires_at }` with `{ organisation_id: 1, idempotency_key: 1 } (unique)` and **TTL index** `{ expires_at: 1 }, { expireAfterSeconds: 0 }`.
    - `AuditLog { _id, organisation_id, actor_type, actor_id, action, resource_type, resource_id, metadata, ip_address, created_at }` with `{ organisation_id: 1, created_at: -1 }`.

---

## 3. MongoDB Atlas Schema & Atlas Search Reference

Executable `mongosh` collection `$jsonSchema` validators, compound/TTL indexes, and Atlas Search index definitions live in [`docs/mongo-schema.js`](./mongo-schema.js).

---

## 4. Engineering Standards

### 4.1 Monorepo Folder Structure
```text
hack-a-verse/
├── apps/
│   ├── api/                 # Fastify Modular Monolith + BullMQ Workers
│   │   ├── src/modules/     # auth, tenants, campaigns, assessments, sessions, execution, psychometric, reporting, integrations, webhooks
│   │   ├── src/shared/      # mongo (Mongoose + tenantPlugin), redis, logger, errors, crypto, storage, llm
│   │   └── src/db/          # Mongoose models, index sync & seed scripts
│   ├── recruiter/           # Next.js 15 App (/app)
│   ├── candidate/           # Next.js 15 App (/assess)
│   └── integrator/          # Next.js 15 Reference ATS Consumer App (/integrator)
├── packages/
│   ├── contracts/           # Shared Zod DTOs, TypeScript types, Error codes, Webhook payloads
│   ├── psychometric-engine/ # Pure deterministic WBPI-40 item bank & scoring engine
│   └── ui/                  # Shared Tailwind tokens, primitives, charts
├── docs/                    # Architecture, mongo-schema.js & OpenAPI specs
└── docker-compose.yml       # Redis, Judge0, MinIO, Mailhog (+ optional local mongo-rs)
```

### 4.2 Tenant Isolation Plugin Standard (`tenantIsolationPlugin`)
Every Mongoose schema for tenant-owned collections MUST apply `tenantIsolationPlugin`:
- Injects `organisation_id` automatically from `AsyncLocalStorage` (`TenantContext.getOrgId()`).
- Hooks `pre(['find', 'findOne', 'countDocuments', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'aggregate'])` to enforce `filter.organisation_id = orgId` (unless `{ bypassTenantScope: true }` is explicitly passed by an audited system routine).
- Throws `TENANT_CONTEXT_MISSING` if invoked outside a tenant context.

### 4.3 Naming, API Envelope, Validation, Logging & Testing
- **Database**: `snake_case` plural collection names and `snake_case` fields matching `docs/openapi.yaml`.
- **API Envelope**: `{ success: boolean, data?: T, error?: { code, message, details }, meta: { request_id, pagination? } }`.
- **Validation & NoSQL Injection Prevention**: Every route validates `params`, `query`, and `body` via strict Zod schemas (`.strict()`). Strip/reject any user-supplied keys starting with `$` or containing `.` before Mongoose queries.
- **Logging**: `pino` structured JSON; redact `authorization`, `x-api-key`, `password`, `otp`, `source_code`, `signing_secret`, and `MONGODB_URI`.
- **Testing**: `Vitest` unit tests + integration tests against `mongodb-memory-server` (Replica Set mode for ACID transactions) verifying cross-tenant isolation, hidden test redaction, OTP lockout, and webhook outbox/retry.
- **Migrations / Index Sync**: Idempotent startup/CLI script (`pnpm db:sync-indexes`) applying `$jsonSchema` validators and `model.syncIndexes()`.
