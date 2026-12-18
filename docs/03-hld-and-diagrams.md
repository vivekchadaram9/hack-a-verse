# 03 — High-Level Design (HLD) & Architecture Diagrams

> **Architecture Style**: **Modular Monolith + Isolated High-Compute Workers**  
> **Repository Evaluation**: `d:\Office\Hack-a-verse` is greenfield; the stack below is chosen for maximal hackathon velocity, strict TypeScript contract sharing, and clean production scalability.

---

## 1. Technology Stack & Trade-Off Decisions

| Layer | Chosen Technology | Alternative Rejected | Rationale & Evolution Path |
|---|---|---|---|
| **Monorepo** | **pnpm workspaces + Turborepo** | Polyrepo or uncoordinated folders | Enables shared TypeScript types, Zod schemas, OpenAPI types, and UI tokens (`packages/shared`, `packages/ui`) across Recruiter, Candidate, Integrator, and Backend. |
| **Frontend Apps** | **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4** | Separate Vite + Angular/Vue apps | One cohesive React ecosystem; SSR/App Router routing; Monaco Editor (`@monaco-editor/react`) for Coding IDE; Recharts for Psychometric radar charts. |
| **Backend API** | **Node.js 22 + TypeScript + Fastify (Modular Monolith)** | Microservices (Java + Node + Python) on Day 1 | Zero network serialization overhead between modules (`iam`, `campaigns`, `assessments`, `execution`, `psychometric`, `reporting`, `webhooks`). Modules communicate via typed internal service interfaces and BullMQ events, ready to extract later. |
| **Database** | **MongoDB Atlas (MongoDB 7/8) + Mongoose ODM** | PostgreSQL-only or unindexed raw driver | Native document nesting for complex skill trees, JD summaries, question variants, and decoupled report breakdowns; Atlas Search (`$search`) for fast candidate/campaign lookup; Replica Set multi-document ACID transactions for outbox consistency. |
| **Cache / Queues** | **Redis 7 + BullMQ** | RabbitMQ / Kafka | Single lightweight dependency powering rate limiting, OTP storage (TTL), session caching, and durable async queues (AI gen, code eval, email, webhook retries). |
| **Code Execution** | **Judge0 CE (Docker) / Ephemeral Isolated Runner Adapter** | `eval()` or raw `child_process` on host | Hardware/OS-level `cgroups` + `nsjail`/container isolation with strict CPU, memory, PID, and `network=none` limits. Abstracted behind `ICodeRunner` so local Docker fallback works seamlessly. |
| **AI / LLM** | **Provider-Agnostic `ILLMProvider` (Gemini 2.5 / OpenAI GPT-4o)** | Hardcoded vendor SDK calls | Structured JSON-schema output for JD skill extraction and coding question synthesis, with deterministic mock/seed fallback for offline hackathon demos. |
| **Object Storage** | **S3-Compatible Adapter (MinIO / Local Disk in Dev, S3/R2 in Prod)** | Storing large binary blobs in MongoDB GridFS | Keeps Atlas documents lean (well under the 16MB BSON limit); stores JD documents, Excel imports, and optional proctoring snapshots via pre-signed or authenticated streaming routes. |
| **Email** | **Nodemailer (SMTP / Mailhog in Dev, Resend/SES in Prod)** | Hardcoded external SMTP only | Zero external failure during local hackathon testing via Mailhog/Ethereal, one env var swap for production SES/Resend. |

---

## 2. High-Level Architecture Evaluation (16 Domains)

### 2.1 Frontend Architecture
- Three logically separated Next.js applications (or route-isolated zones behind a reverse proxy) sharing `packages/ui` and `packages/contracts`:
  1. **`apps/recruiter` (`/app`)**: Authenticated B2B workspace (campaigns, JD wizard, candidate CSV/XLSX import, monitoring, reports, webhook/API settings).
  2. **`apps/candidate` (`/assess`)**: Ultra-lean, distraction-free exam shell (invite validation, OTP, readiness checks, Monaco IDE, WBPI-40 UI, confirmation). Zero recruiter code bundled.
  3. **`apps/integrator` (`/integrator`)**: Reference ATS/HRIS consumer app demonstrating external campaign triggers, candidate enrollment, HMAC-verified webhook ingestion, and report consumption.

### 2.2 Backend Architecture (Modular Monolith)
Strict domain module boundaries inside `apps/api/src/modules/`:
- `auth` (JWT, OTP, API Key auth, RBAC guards)
- `tenants` (Organisations, users, roles, settings)
- `campaigns` (Campaigns, JD upload/parse, extracted skills)
- `assessments` (Configs, question generation, WBPI-40 catalog, candidate roster, scheduling)
- `sessions` (Candidate exam lifecycle, server-authoritative timers, autosave)
- `execution` (Coding submission dispatch, Judge0/sandbox adapter, test-case grading)
- `psychometric` (WBPI-40 scoring engine, norm banding, narrative synthesis)
- `proctoring` (Event ingestion, integrity summary calculation)
- `reporting` (Immutable `AssessmentReport` assembly, CSV/JSON/PDF export)
- `integrations` (Public `/api/v1/integrations/*` surface, idempotency middleware)
- `webhooks` (Outbox listener, HMAC signing, BullMQ exponential backoff & DLQ)
- `notifications` (Email dispatch for OTPs & invitations)

### 2.3 Authentication & Authorisation
- **Recruiter / Admin / Hiring Manager**: `POST /auth/login` -> Argon2id password verify -> Short-lived `Access JWT` (15m) in `HttpOnly; SameSite=Lax; Secure` cookie (or Bearer header) + Rotating `Refresh Token` (7d) stored hashed in DB.
- **Candidate**: Opaque 32-byte URL-safe `inviteToken` -> `POST /candidate/otp/request` -> 6-digit CSPRNG OTP stored as Argon2/SHA-256 hash in Redis (`TTL=600s`, max 5 attempts) -> `POST /candidate/otp/verify` -> Scoped `CandidateSession JWT` bound to `(session_id, campaign_candidate_id, organisation_id)`.
- **API Consumer**: `X-API-Key: sb_live_<prefix>_<secret>` verified via SHA-256 lookup against `api_keys` table; enforces key scopes and `organisation_id`.

### 2.4 Multi-Tenant Architecture
- **Shared Atlas Cluster, Shared Database, Strict Tenant Discrimination**: Every tenant-owned document carries `organisation_id`.
- **Two-Layer Enforcement**:
  1. Application-layer `TenantContext` (`AsyncLocalStorage`) injects `organisationId` from verified token/API key into every service call (never accepted from request body/query).
  2. Mandatory Mongoose `tenantIsolationPlugin` installed on all tenant schemas: automatically prepends `{ organisation_id }` to all queries/updates/aggregations and throws a fatal error if a query runs without an active tenant scope (unless explicitly marked `bypassTenantScope` for Super Admin / invite-token pre-auth lookup).

### 2.5 Database Architecture (MongoDB + Atlas)
- **MongoDB Atlas (Replica Set)** with Mongoose 8 ODM, strict schema validation (`$jsonSchema` + Zod), UTC `Date` timestamps, and compound `{ organisation_id: 1, ... }` indexes on every collection.
- **Document Boundaries (16MB BSON Safety)**:
  - *Embedded inside parent*: bounded nested structures (`ExtractedSkill[]` tree on `JobDescription`, `QuestionVariant[]` & `TestCase[]` on `Question`, `coding_breakdown` & `psychometric_profile` on `AssessmentReport`).
  - *Separate referenced collections*: unbounded or high-write entities (`candidates`, `campaign_candidates`, `assessment_sessions`, `coding_submissions`, `code_executions`, `psychometric_responses`, `proctoring_events`, `webhook_deliveries`, `audit_logs`).
- **MongoDB Atlas Search**: Compound autocomplete/exact-boost search index on `candidates` (`full_name_lower`, `email_lower`, `external_candidate_id`) and `assessment_campaigns` (`title`) scoped by `organisation_id`.
- **Transactional Outbox**: Multi-document ACID Replica Set transactions (`session.withTransaction(...)`) commit business state transitions alongside `webhook_events` outbox documents.

### 2.6 File Storage
- `IObjectStorage` interface (`putObject`, `getObject`, `getSignedUrl`, `deleteObject`).
- Buckets/prefixes partitioned by tenant: `{organisation_id}/jds/{uuid}.pdf`, `{organisation_id}/imports/{uuid}.xlsx`, `{organisation_id}/proctoring/{session_id}/{ts}.jpg`.
- Magic-byte MIME verification + 5MB limit on upload before storage write.

### 2.7 Assessment Generation Pipeline
1. Recruiter uploads/pastes JD -> text extracted (`pdf-parse` / `mammoth` / raw UTF-8).
2. `campaigns` module invokes `ILLMProvider.extractSkills(jdText)` -> returns structured `{ skills[], seniority, suggestedCategories }`.
3. Recruiter edits/confirms skills and selects configuration.
4. `assessments` module invokes `ILLMProvider.generateCodingQuestion(skills, difficulty, languages)` -> produces problem markdown, starter code templates per language, **2+ public sample cases**, and **6+ hidden evaluation cases** (edge, stress, boundary).
5. **Validation Gate**: Before presenting generated questions to the recruiter, the backend optionally runs the LLM-provided reference solution against all generated test cases in the sandbox to guarantee 100% test-case validity!

### 2.8 Code Execution Architecture
- **Never execute untrusted candidate code inside the Node.js API process.**
- Candidate clicks **Run Sample**: API enqueues/dispatches to Sandbox Worker -> runs against `is_hidden = false` test cases ONLY -> returns stdout, stderr, runtime ms, memory KB, and pass/fail diff.
- Candidate clicks **Submit Code**: API records `CodingSubmission` (`PENDING`), enqueues `code-eval` BullMQ job -> Sandbox Worker executes against **ALL** test cases (`is_hidden = false` + `is_hidden = true`) -> stores `CodeExecution` rows -> computes server-authoritative score -> returns aggregate pass count (`e.g., 7/8 cases passed`) without leaking hidden inputs/outputs to candidate.

### 2.9 AI/LLM Integration
- Central `LLMService` with:
  - Strict Zod schema validation + auto-retry (up to 2 repairs) on malformed LLM JSON.
  - Prompt injection defense: JD text wrapped in XML delimiters with explicit system instruction ignoring directives inside candidate/JD text.
  - Token & cost logging per `organisation_id`.
  - `LLM_MODE=mock|live` toggle so hackathon demos work deterministically even without internet/API quota.

### 2.10 Psychometric Scoring Engine
- Pure, deterministic TypeScript module (`packages/psychometric-engine`)—**no LLM needed to compute scores**.
- Evaluates 40 items (`WBPI-40`) mapped across 8 dimensions (`DOM`, `EXT`, `PAT`, `FRM`, `DEC`, `ADP`, `LED`, `COL`).
- Handles reverse-scored Likert items and ipsative forced-choice weights, normalizing each dimension to `0–100`.
- Generates deterministic non-diagnostic narrative descriptors based on band (`Low 0–35`, `Balanced 36–64`, `High 65–100`).

### 2.11 Proctoring Architecture
- Event-driven telemetry pipeline: Candidate client captures `TAB_SWITCH`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `PASTE_BURST`, `SCREEN_SHARE_ENDED`, `CAM_PERMISSION_LOST` and batches via `POST /candidate/sessions/:id/proctoring-events` (best-effort, non-blocking).
- Optional periodic webcam frame capture (every 30s if enabled in config) uploaded to object storage; metadata logged in `ProctoringEvent`.
- Integrity Summary computed server-side (`CLEAN`, `LOW_SIGNAL`, `REVIEW_RECOMMENDED`)—never auto-rejects candidates silently.

### 2.12 Reporting Engine
- Triggered automatically when `AssessmentSession` transitions to `SUBMITTED` (after all pending `CodingSubmission` evaluations finish).
- Produces an immutable `AssessmentReport` snapshot containing:
  - Separate `coding_summary` (`total_score`, `max_score`, `percentage`, per-problem test breakdown, code snapshot).
  - Separate `psychometric_summary` (8 dimension scores, band labels, non-diagnostic disclaimer & descriptors).
  - `proctoring_summary` (counts by severity).
- Supports JSON API retrieval, CSV cohort export, and printable/PDF report view.

### 2.13 Notification System
- BullMQ `notifications` queue handles `INVITE_EMAIL`, `OTP_EMAIL`, `REMINDER_EMAIL`.
- Template rendering via React Email / Handlebars with tenant name and non-guessable invite URLs.
- Idempotency key prevents duplicate invite sends on retry.

### 2.14 Webhook Delivery Architecture
- **Transactional Outbox Pattern**: State transitions (`candidate.invited`, `candidate.started`, `assessment.submitted`, `report.generated`) insert a `WebhookEvent` document inside the same MongoDB Replica Set transaction (`session.withTransaction`) as the business update.
- BullMQ `webhooks` worker fans out to active matching `WebhookEndpoint`s for that `organisation_id`.
- Signs `{timestamp}.{rawBody}` with `HMAC-SHA256(endpoint.signing_secret)`.
- Exponential backoff retries (`1m, 5m, 30m, 2h, 12h` in prod; accelerated `5s, 15s, 45s` configurable in hackathon mode) -> `DEAD_LETTER` after max attempts, with manual Replay endpoint.

### 2.15 Observability
- Structured JSON logs (`pino`) with `correlation_id`, `organisation_id`, `user_id`, `session_id` (zero PII/secrets in logs).
- Prometheus `/metrics` endpoint (HTTP latency histograms, sandbox queue depth, webhook failure rate).
- Health probes: `/api/v1/health/live`, `/api/v1/health/ready` (checks DB + Redis + Sandbox), `/api/v1/health/probe?size=1` (1-byte candidate latency check).

### 2.16 Deployment Architecture
- **Hackathon / Dev**: Single `docker-compose.yml` running Redis, Judge0 (or sandbox runner), Mailhog, MinIO, Backend API + Workers, and Next.js frontends, connected to **MongoDB Atlas** (or a local MongoDB Replica Set container for offline dev).
- **Commercial SaaS**: Stateless API containers behind Load Balancer/Nginx, dedicated autoscaling Sandbox Worker Pool (isolated private subnet, `network=none` containers), **MongoDB Atlas Dedicated Cluster** (M10+ with continuous backups, Atlas Search, and private peering), Managed Redis, S3/R2, and CDN-backed Next.js apps.

---

## 3. Architecture & Sequence Diagrams (Mermaid)

### 3.1 System Context Diagram
```mermaid
C4Context
    title WelHire Test Labs — System Context Diagram

    Person(recruiter, "Recruiter / Hiring Manager", "Creates campaigns, reviews skills & reports")
    Person(orgAdmin, "Organisation Admin", "Manages org users, API keys, webhooks")
    Person(candidate, "Candidate", "Verifies OTP, completes Coding & Psychometric exams")
    System_Ext(ats, "External ATS / HRIS / Integrator", "Triggers campaigns & consumes webhooks/reports")

    System(signalbench, "WelHire Test Labs Platform", "Multi-tenant SaaS assessment platform (Coding + Psychometric)")

    System_Ext(llm, "LLM Provider (Gemini / OpenAI)", "Skill extraction & coding problem synthesis")
    System_Ext(email, "Email Provider (SES / SMTP)", "Dispatches invite links & OTP codes")
    System_Ext(sandbox, "Isolated Code Sandbox", "Executes untrusted candidate code safely")

    Rel(recruiter, signalbench, "Uses via Web UI", "HTTPS")
    Rel(orgAdmin, signalbench, "Configures Org & Integrations", "HTTPS")
    Rel(candidate, signalbench, "Takes Assessment", "HTTPS")
    Rel(ats, signalbench, "Calls REST API v1 & receives Webhooks", "HTTPS + HMAC")
    Rel(signalbench, llm, "Extracts JD skills & generates problems", "HTTPS")
    Rel(signalbench, email, "Sends invites & OTPs", "SMTP / API")
    Rel(signalbench, sandbox, "Runs candidate code against test cases", "Internal HTTP / Docker")
```

### 3.2 Container / Component Architecture Diagram
```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        RecApp["Recruiter Web App (/app)\nNext.js + Tailwind"]
        CandApp["Candidate Exam App (/assess)\nNext.js + Monaco + WebRTC checks"]
        IntApp["Integrator Sandbox (/integrator)\nNext.js Reference Consumer"]
    end

    Proxy["Reverse Proxy / API Gateway (Nginx)"]

    subgraph Core["Backend Modular Monolith (Fastify + TypeScript)"]
        AuthMod["Auth & RBAC Guard"]
        CampMod["Campaign & JD Module"]
        AssessMod["Assessment & Question Module"]
        SessMod["Candidate Session & Proctoring"]
        PsychMod["Psychometric Engine (WBPI-40)"]
        ReportMod["Reporting Engine"]
        IntMod["Integration API v1 & Webhook Outbox"]
    end

    subgraph Async["Workers & Compute"]
        BullQ["Redis + BullMQ Queues"]
        Worker["Background Worker\n(AI Gen, Email, Webhooks, Reports)"]
        Sandbox["Code Execution Sandbox\n(Judge0 / Isolated Docker)"]
    end

    subgraph Data["Data & Storage"]
        MDB[("MongoDB Atlas\n(Replica Set + Atlas Search)")]
        Obj[("Object Storage\n(S3 / MinIO)")]
        LLM["LLM Provider API"]
        SMTP["Email / SMTP"]
    end

    Clients -->|HTTPS| Proxy
    Proxy --> Core
    Core --> MDB
    Core --> Obj
    Core --> BullQ
    BullQ --> Worker
    Worker --> MDB
    Worker --> Sandbox
    Worker --> LLM
    Worker --> SMTP
    Worker -->|Signed POST| IntApp
```

### 3.3 Recruiter Workflow Sequence Diagram
```mermaid
sequenceDiagram
    actor R as Recruiter
    participant UI as Recruiter App
    participant API as Backend API
    participant LLM as LLM Service
    participant DB as MongoDB Atlas
    participant Q as BullMQ / Email

    R->>UI: Create Campaign & Upload/Paste JD
    UI->>API: POST /campaigns/:id/jd
    API->>DB: Save JobDescription
    API->>LLM: Extract skills & role metadata
    LLM-->>API: Structured skills[] + seniority
    API->>DB: Save ExtractedSkill rows
    API-->>UI: Return extracted skills
    R->>UI: Edit/add skills & configure Coding/Psychometric
    UI->>API: PUT /campaigns/:id/configuration
    API->>API: Generate/confirm Coding Qs & WBPI-40
    R->>UI: Upload Candidate Excel/CSV
    UI->>API: POST /campaigns/:id/candidates/import
    API->>API: Parse & validate rows
    API-->>UI: Preview (Valid / Errors)
    R->>UI: Confirm Import & Schedule Window
    UI->>API: POST /campaigns/:id/schedule
    API->>DB: Set status=SCHEDULED, enqueue invite emails
    API->>Q: Enqueue INVITE_EMAIL jobs
    Q-->>R: Emails dispatched to candidates
```

### 3.4 Candidate Assessment Sequence Diagram
```mermaid
sequenceDiagram
    actor C as Candidate
    participant UI as Candidate App
    participant API as Backend API
    participant Redis as Redis (OTP/RateLimit)
    participant DB as MongoDB Atlas
    participant Q as BullMQ

    C->>UI: Open /assess/:inviteToken
    UI->>API: GET /candidate/invitations/:token
    API->>DB: Validate token & expiry
    API-->>UI: Masked email + campaign summary
    C->>UI: Click "Send OTP"
    UI->>API: POST /candidate/otp/request
    API->>Redis: Store hashed 6-digit OTP (TTL 10m)
    API->>Q: Enqueue OTP_EMAIL
    C->>UI: Enter 6-digit OTP
    UI->>API: POST /candidate/otp/verify
    API->>Redis: Verify OTP & attempts
    API->>DB: Transition Candidate -> OTP_VERIFIED
    API-->>UI: Scoped CandidateSession JWT
    C->>UI: Accept Privacy & Run Readiness Checks
    C->>UI: Click "Start Assessment"
    UI->>API: POST /candidate/sessions/start
    API->>DB: Freeze started_at & deadline_at, emit candidate.started
    API-->>UI: Locked Questions (public cases only) + WBPI items
    C->>UI: Complete Coding + Psychometric
    UI->>API: POST /candidate/sessions/submit
    API->>DB: Mark SUBMITTED, enqueue report & webhooks
    API-->>UI: Completion Receipt
```

### 3.5 Coding Question Generation Sequence Diagram
```mermaid
sequenceDiagram
    actor R as Recruiter
    participant UI as Recruiter App
    participant API as Backend API
    participant LLM as LLM Provider
    participant SB as Code Sandbox
    participant DB as MongoDB Atlas

    R->>UI: Click "Generate Coding Questions"
    UI->>API: POST /campaigns/:id/questions/generate
    API->>LLM: Prompt (skills, difficulty, languages, strict JSON schema)
    LLM-->>API: Problem statement + starter code + ref solution + public/hidden tests
    API->>API: Validate JSON via Zod
    API->>SB: Dry-run reference solution against all test cases
    SB-->>API: 100% test cases verified passing
    API->>DB: Persist Question, QuestionVariants, TestCases (is_hidden flag)
    API-->>UI: Return generated problems for Recruiter review
```

### 3.6 Coding Execution & Evaluation Sequence Diagram
```mermaid
sequenceDiagram
    actor C as Candidate
    participant IDE as Candidate IDE
    participant API as Backend API
    participant Q as BullMQ (code-eval)
    participant SB as Sandbox Runner
    participant DB as MongoDB Atlas

    Note over C,DB: Flow A — Run Sample Tests (Interactive)
    C->>IDE: Click "Run Sample Tests"
    IDE->>API: POST /candidate/sessions/coding/run-sample
    API->>DB: Fetch ONLY TestCases WHERE is_hidden = false
    API->>SB: Execute code against sample inputs
    SB-->>API: Stdout / Runtime / Pass-Fail per sample
    API-->>IDE: Sample results (hidden cases never touched)

    Note over C,DB: Flow B — Submit Code (Server-Authoritative Grading)
    C->>IDE: Click "Submit Code"
    IDE->>API: POST /candidate/sessions/coding/submit
    API->>DB: Insert CodingSubmission (status=QUEUED)
    API->>Q: Enqueue full evaluation job
    API-->>IDE: 202 Accepted (submission_id)
    Q->>DB: Fetch ALL TestCases (public + hidden)
    Q->>SB: Execute code against each test case with CPU/Mem caps
    SB-->>Q: Execution results
    Q->>DB: Store CodeExecution rows & update CodingSubmission score
    IDE->>API: Poll GET /candidate/sessions/coding/submissions/:id
    API-->>IDE: Aggregate pass counts ONLY (e.g. "7/8 passed", hidden I/O masked)
```

### 3.7 Psychometric Scoring Sequence Diagram
```mermaid
sequenceDiagram
    actor C as Candidate
    participant UI as Psychometric UI
    participant API as Backend API
    participant Engine as WBPI-40 Scoring Engine
    participant DB as MongoDB Atlas

    loop For items 1..40
        C->>UI: Select Likert (1-5) or Forced-Choice (A/B)
        UI->>API: PUT /candidate/sessions/psychometric/responses
        API->>DB: Upsert PsychometricResponse (response_value, latency_ms)
        API-->>UI: 200 OK (Saved)
    end
    C->>UI: Submit Assessment
    UI->>API: POST /candidate/sessions/submit
    API->>Engine: Compute 8 dimension scores (apply reverse & ipsative weights)
    Engine-->>API: Normalized 0-100 scores + Band labels + Non-diagnostic summary
    API->>DB: Persist PsychometricResult (separate from Coding scores)
```

### 3.8 Report Generation Sequence Diagram
```mermaid
sequenceDiagram
    participant API as Session Submit / Eval Worker
    participant Q as BullMQ (reports)
    participant DB as MongoDB Atlas
    participant Outbox as Webhook Outbox

    API->>Q: Enqueue GENERATE_REPORT (session_id)
    Q->>DB: Load CodingSubmissions + CodeExecutions
    Q->>DB: Load PsychometricResult
    Q->>DB: Load ProctoringEvents
    Q->>Q: Assemble decoupled AssessmentReport JSON
    Q->>DB: TX: Insert AssessmentReport + update CampaignCandidate=REPORT_READY + Insert WebhookEvent(report.generated)
    Q->>Outbox: Trigger webhook fan-out job
```

### 3.9 Webhook Delivery Sequence Diagram
```mermaid
sequenceDiagram
    participant Outbox as Webhook Worker
    participant DB as MongoDB Atlas
    participant Ext as Integrator Endpoint

    Outbox->>DB: Load WebhookEvent + active WebhookEndpoints for org_id
    Outbox->>Outbox: Compute HMAC-SHA256(secret, ts + "." + payload)
    Outbox->>Ext: POST endpoint.url (X-SignalBench-Signature, X-SignalBench-Event-Id)
    alt 2xx Response within 5s
        Ext-->>Outbox: 200 OK
        Outbox->>DB: Log WebhookDelivery (status=DELIVERED)
    else Timeout or 5xx/4xx
        Ext-->>Outbox: 500 / Timeout
        Outbox->>DB: Log WebhookDelivery (status=FAILED, attempt++)
        Outbox->>Outbox: Schedule exponential backoff retry (or DEAD_LETTER after max attempts)
    end
```

### 3.10 Deployment / Infrastructure Diagram
```mermaid
flowchart LR
    Internet((Internet)) --> WAF["TLS / Reverse Proxy (Nginx)"]
    WAF --> Web["Next.js Apps\n(Recruiter, Candidate, Integrator)"]
    WAF --> API["Fastify API Pods\n(Stateless Autoscale)"]
    API --> MDB[("MongoDB Atlas\nReplica Set + Atlas Search")]
    API --> Redis[("Redis 7\nCache + BullMQ")]
    API --> S3[("S3 / MinIO\nJDs & Media")]
    Redis --> Workers["Async Worker Pods\n(AI, Email, Reports, Webhooks)"]
    Workers --> PG
    Workers --> SandboxPool["Isolated Sandbox Pool\n(Judge0 / Docker network=none)"]
    Workers --> ExtLLM["LLM API"]
    Workers --> ExtMail["SES / SMTP"]
```
