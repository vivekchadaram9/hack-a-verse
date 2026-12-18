# 01 — Product Requirements Document (PRD), User Journeys & Sitemap

> **Platform Name**: **WelHire Test Labs** (Working Product Name — isolated via brand configuration for easy white-labeling)  
> **Document Status**: Implementation-Ready Specification (v1.0)  
> **Repository Evaluation**: `d:\Office\Hack-a-verse` is a greenfield directory (no pre-existing codebase, `package.json`, or `.git` history). All specifications below establish the clean Day-0 baseline.

---

## 1. Product Vision & Positioning

**WelHire Test Labs** is a multi-tenant B2B SaaS technical and workplace behavioural assessment platform engineered for modern hiring teams and ATS/HRIS integrators.

### 1.1 Market Positioning & Differentiation
Inspired by the workflow clarity and enterprise reliability of platforms such as Equip Test Labs, TestGorilla, Mercer Mettl, HackerRank Assessments, CodeSignal, and Predictive Index, WelHire Test Labs differentiates through:
1. **JD-to-Assessment Synthesis**: Recruiters paste or upload a Job Description (`PDF`/`DOCX`/text), and an LLM pipeline extracts structured skills, seniority expectations, and recommended assessment weights—editable by the recruiter before any question is generated.
2. **Dual-Lens Signal Separation**: Initially supports **exactly two** distinct assessment categories:
   - **Coding Assessment** (objective technical capability).
   - **Psychometric Assessment** (workplace behavioural preference profile).
3. **API-First & Webhook-Native**: Every assessment campaign, invitation, status transition, and report is accessible via scoped REST APIs and HMAC-SHA256 signed webhooks for seamless ATS/HRIS integration.

### 1.2 Scope Boundaries & Ethical Guardrails
1. **Strict Two-Category Scope (v1)**: No MCQ trivia banks, video-interview bots, SQL-sandbox-only modules, or domain-specific aptitude tests in v1. Every assessment configuration is `CODING`, `PSYCHOMETRIC`, or `COMBINED` (`CODING` + `PSYCHOMETRIC`).
2. **Original IP Only**: Zero copied branding, question banks, norms, or proprietary scoring formulas from Predictive Index, HackerRank, TestGorilla, or any third party.
3. **Psychometric Guardrail Policy**:
   - Measures **workplace behavioural preferences**, never clinical traits, personality disorders, IQ, or protected-class attributes.
   - Scores are **never** presented as clinical diagnoses or deterministic predictions of job performance.
   - Technical competence (`Coding Score`) and behavioural profile (`Psychometric Dimensions`) must be stored, rendered, and exported in **separate sections**—never averaged into a single composite "fit" number in P0/P1.
   - Every candidate-facing psychometric screen and recruiter-facing psychometric report must carry a non-diagnostic behavioural guidance notice.

---

## 2. Assessment Categories Specification

### 2.1 Category A: Coding Assessment
Evaluates candidates across 9 core dimensions:
1. **Programming Fundamentals**: Control flow, data types, recursion, string/array manipulation.
2. **Problem-Solving**: Decomposition of ambiguous requirements into algorithmic steps.
3. **Data Structures & Algorithms**: Hash maps, trees, graphs, sorting, sliding window, DP, greedy.
4. **Language-Specific Proficiency**: Idiomatic usage in supported languages (TypeScript/JavaScript, Python, Java, Go, C++).
5. **Code Quality**: Readability, naming, modularity, avoidance of anti-patterns (heuristic + optional LLM rubric review).
6. **Time & Space Complexity**: Efficiency under scaled input constraints (measured via large hidden stress test cases and TLE/MLE bounds).
7. **Edge-Case Handling**: Empty inputs, boundary integers, duplicates, negative values, null/unicode handling.
8. **Test-Case Coverage**: Pass rate across **Public Sample Cases** (visible to candidate) and **Hidden Evaluation Cases** (server-only, never sent to client).
9. **Logical Reasoning**: Deterministic state tracing and multi-constraint satisfaction.

### 2.2 Category B: Psychometric Assessment
An original **Workplace Behavioural Preferences Inventory (WBPI-40)** assessing 8 clearly defined, non-clinical dimensions on a normalized `0–100` bipolar/spectrum scale (where `50` represents balanced situational flexibility rather than "average performance"):

| Code | Dimension | Low Pole (`0–35`) | Balanced (`36–64`) | High Pole (`65–100`) |
|---|---|---|---|---|
| `DOM` | **Dominance / Assertiveness** | Consultative, consensus-seeking | Situationally assertive | Directive, decisive, outcome-driving |
| `EXT` | **Extraversion / Social Interaction** | Reflective, independent focus | Ambivert, task-dependent | Energetic, collaborative, expressive |
| `PAT` | **Patience / Pace Preference** | Urgent, fast-paced, multi-stream | Adaptive tempo | Steady, methodical, deep-focus |
| `FRM` | **Formality / Structure Orientation** | Pragmatic, flexible, improvisational | Structured when needed | Process-driven, detail-strict, compliant |
| `DEC` | **Decision-Making Tendencies** | Intuitive, rapid synthesis | Balanced evidence + judgment | Analytical, data-verified, risk-measured |
| `ADP` | **Adaptability** | Prefers predictable scope | Open to planned change | Thrives in ambiguity and rapid pivots |
| `LED` | **Leadership Tendencies** | Individual contributor / specialist | Peer mentor / situational lead | Vision-setting, delegation, ownership |
| `COL` | **Collaboration Preferences** | Autonomous ownership | Cooperative handoffs | High-alignment co-creation |

**Instrument Design (Original)**:
- **40 items total** (5 items per dimension, mix of 5-point Likert workplace scenario items and ipsative forced-choice pairs to reduce social-desirability bias).
- Estimated completion time: **10–12 minutes** (untimed hard-stop by default, or soft 15-minute pacing guide so reflection isn't artificially punished, while tracking item response latency strictly for anomaly/bot detection).
- Output: 8 dimension scores (`0–100`), band labels, qualitative workplace style summary, and **Non-Diagnostic Role Alignment Notes** (contextual observations, not pass/fail grades).

---

## 3. Users, Roles & Multi-Tenancy RBAC Matrix

### 3.1 Role Definitions
1. **Platform Super Admin (`PLATFORM_SUPER_ADMIN`)**: Cross-tenant operator for platform health, org provisioning, global sandbox quotas, and emergency audit inspection. Does *not* browse tenant PII casually; access is audited.
2. **Organisation Admin (`ORG_ADMIN`)**: Full administrative control within a single `organisation_id`: users, roles, SSO/settings, API keys, webhooks, billing/plan settings, and all campaigns/reports in their org.
3. **Recruiter (`RECRUITER`)**: Creates/manages campaigns, uploads JDs, edits skills, imports/schedules candidates, reviews generated questions, monitors sessions, views/exports reports.
4. **Hiring Manager (`HIRING_MANAGER`)**: Read-only access to assigned campaigns, candidate lists, and detailed assessment reports; can add qualitative review notes/shortlist tags but cannot modify billing, API keys, or proctoring rules.
5. **Candidate (`CANDIDATE`)**: Scoped exclusively to their own `AssessmentSession` via invite token + verified Email OTP session. Zero access to other candidates, hidden test cases, org data, or scoring internals.
6. **Integration / API Consumer (`API_CONSUMER`)**: Non-human machine principal authenticated via scoped `X-API-Key` (or Bearer API token) bound to a single `organisation_id` with granular scopes (`campaigns:read`, `campaigns:write`, `candidates:write`, `reports:read`, `webhooks:manage`).

### 3.2 Multi-Tenant Isolation Rules
- Every tenant-owned collection document carries `organisation_id` (ObjectId/UUID string, indexed and immutable).
- All authenticated queries enforce `organisation_id: authOrgId` via a mandatory Mongoose `tenantIsolationPlugin` (which injects `organisation_id` into `find`, `findOne`, `updateOne`, `updateMany`, `deleteOne`, `aggregate`, and `countDocuments` and rejects unscoped queries) plus strict repository-layer scoping.
- Integration API keys and Webhook endpoints are strictly scoped to one `organisation_id`.

### 3.3 RBAC Permission Matrix

| Resource / Action | `PLATFORM_SUPER_ADMIN` | `ORG_ADMIN` | `RECRUITER` | `HIRING_MANAGER` | `CANDIDATE` | `API_CONSUMER` |
|---|---|---|---|---|---|---|
| Manage Organisations / Global Quotas | Allow | Deny | Deny | Deny | Deny | Deny |
| Org Settings, Users & Roles | Support | Allow | Deny | Deny | Deny | Deny |
| API Keys & Webhook Endpoints | Support | Allow | Read (masked) | Deny | Deny | Scope-based |
| Campaigns (Create / Edit / Archive) | Support | Allow | Allow | Read (assigned) | Deny | Scope: `campaigns:*` |
| JD Upload & Skill Extraction | Deny | Allow | Allow | Read | Deny | Scope: `campaigns:write` |
| Question Generation & Review | Deny | Allow | Allow | Read | Deny | Scope: `campaigns:write` |
| Candidate Import & Scheduling | Deny | Allow | Allow | Read | Deny | Scope: `candidates:write` |
| Live Session Monitoring | Deny | Allow | Allow | Read | Deny | Scope: `campaigns:read` |
| Candidate Assessment Execution | Deny | Deny | Deny | Deny | Own Session Only | Deny |
| Assessment Reports & Exports | Support (no PII default) | Allow | Allow | Allow (assigned) | Completion receipt only | Scope: `reports:read` |
| Audit Logs (Org-scoped) | Global | Allow (Org) | Read (Own actions) | Deny | Deny | Deny |

---

## 4. Feature Breakdown (P0 / P1 / P2)

| Domain | P0 — Hackathon Working MVP | P1 — Important Enhancements | P2 — Commercial SaaS Production |
|---|---|---|---|
| **Tenancy & Auth** | Org signup/onboarding, Email+Password JWT auth, RBAC (`ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER`), tenant-scoped queries | SAML/OIDC SSO (Keycloak/Auth0), MFA for admins, Super Admin console | Custom domains, SCIM directory sync, SOC2 audit export |
| **Campaigns & JD** | Campaign wizard, manual JD or `.txt/.pdf/.docx` upload, LLM skill extraction, editable skill chips + custom skills | Skill taxonomy library, role templates, reusable campaign blueprints | Multi-round hiring pipelines, collaborative approvals |
| **Assessment Config** | Select `CODING` / `PSYCHOMETRIC` / `BOTH`, difficulty, duration, allowed languages, proctoring toggles | Custom test-case authoring, question bank reuse, weighted skill scoring | Adaptive difficulty (CAT), custom psychometric norm groups |
| **Question Engine** | LLM coding question generator (prompt + starter code + sample & hidden test cases), recruiter review/regenerate; WBPI-40 psychometric bank | Plagiarism/similarity fingerprint check, multi-variant randomization | Pair-programming live mode, multi-file project tasks |
| **Candidate Mgmt** | Excel/CSV bulk upload with row validation + manual entry, invite email dispatch, status tracking | Bulk reschedule, reminder emails, candidate search/filtering | ATS bi-directional sync (Greenhouse, Lever, Keka) |
| **Candidate Exam** | Invite link -> Email OTP -> Instructions & Privacy -> Browser/Device + Camera/Mic/Screen/Network checks -> Monaco Coding IDE (Run Sample + Submit) -> Psychometric UI -> Confirmation | Offline resilience / local draft autosave recovery, keyboard shortcuts, accessibility high-contrast mode | LiveKit real-time AI proctor / follow-up, multi-monitor OS lock |
| **Code Execution** | Isolated Docker/Judge0 sandbox runner, sample test feedback vs hidden test evaluation, TLE/MLE enforcement | AST static code quality metrics, complexity estimation | GPU/custom container images, database/API tasks |
| **Proctoring** | Tab-switch, focus-loss, paste-burst, fullscreen-exit telemetry + periodic webcam snapshot metadata (when enabled) | Face presence / multi-face check worker, screen-share stream health monitor | Continuous AI video/gaze pipeline over RabbitMQ |
| **Reporting** | Candidate result list, detailed Coding + Psychometric report (radar/bar chart, test pass summary, code viewer, non-diagnostic behavioural summary), JSON/CSV export | PDF report export, Hiring Manager review notes, candidate comparison matrix | Cohort benchmarking, bias/adverse-impact analytics |
| **Integrations** | API Key generation, Public REST API (create campaign/candidates, fetch report), Webhook endpoints + HMAC-SHA256 signed delivery + retry queue + Delivery logs | Webhook replay UI, Reference Integrator Consumer Demo App, OpenAPI Swagger explorer | OAuth2 client credentials, Marketplace app store, event streaming |

---

## 5. Complete User Journeys

### 5.1 Recruiter End-to-End Journey (16 Steps)
1. **Login**: Recruiter authenticates into `app.welhire.local` (or `/app`) with tenant context resolved.
2. **Create Campaign**: Clicks "New Campaign", enters role title, department, target seniority, and hiring manager.
3. **JD Input**: Uploads PDF/DOCX/TXT JD or pastes JD text manually.
4. **Skill Extraction**: Backend extracts structured skills, experience range, and suggested assessment mix; UI shows streaming/loading progress.
5. **Skill Review & Edit**: Recruiter toggles extracted skills, adjusts importance (`Must-have` / `Nice-to-have`), and deletes false positives.
6. **Manual Skill Addition**: Adds custom skills (e.g., `Redis`, `Graph Algorithms`) with autocomplete.
7. **Category Selection**: Chooses `Coding`, `Psychometric`, or `Both` (`COMBINED`).
8. **Configuration**: Sets difficulty (`Junior` / `Mid` / `Senior`), total coding duration, allowed programming languages, proctoring flags (camera, screen-share, tab-lock), and expiry window. Recruiter reviews/regenerates AI-generated coding problems and inspects sample + hidden cases.
9. **Candidate Import**: Downloads sample `.xlsx/.csv` template and uploads candidate sheet, or adds candidates via inline form.
10. **Validation**: System parses rows, validates email format, duplicate detection, language preferences, and highlights row-level errors for inline fix before confirm.
11. **Candidate Review**: Reviews validated candidate roster (`Valid`, `Duplicate skipped`, `Invalid`).
12. **Schedule**: Sets assessment availability window (`start_at`, `expires_at`) and timezone, clicks "Schedule & Send Invites".
13. **Email Dispatch**: Notification worker sends personalized invite emails containing unique opaque invite tokens (`?token=...`).
14. **Live Monitoring**: Tracks candidate funnel (`INVITED` -> `OTP_VERIFIED` -> `IN_PROGRESS` -> `SUBMITTED` -> `REPORT_READY`) and proctoring flags.
15. **Reports & Analytics**: Views campaign pass rates, dimension distributions, and drills into individual candidate Coding + Psychometric reports.
16. **Export / Consume**: Exports CSV/PDF or configures Webhooks & API Keys so external ATS receives `report.generated` payloads automatically.

### 5.2 Candidate End-to-End Journey (10 Steps)
1. **Receives Invitation**: Opens email with campaign title, duration, expiry deadline, and unique assessment URL.
2. **Opens Unique Link**: Lands on `/assess/:inviteToken`; system validates token state (not expired, not already submitted) without exposing org secrets.
3. **Email OTP Verification**: Requests 6-digit OTP to invited email; enters OTP within 10-minute TTL (max 5 attempts, rate-limited). Receives short-lived scoped Candidate Session JWT.
4. **Instructions & Privacy Notice**: Reads clear breakdown of sections (Coding / Psychometric), duration, rules, and explicit privacy/proctoring consent notice (including non-diagnostic psychometric statement).
5. **Grants Permissions**: Explicitly accepts terms & privacy consent; grants camera/mic/screen-share permissions *only if* enabled in `AssessmentConfiguration`.
6. **System Readiness Checks**: Runs automated browser compatibility, camera/mic device check (if enabled), screen-share surface check (if enabled), and lightweight 1-byte latency/bandwidth probe (`/api/v1/health/probe?size=1`).
7. **Starts Assessment**: Clicks "Start Assessment"; server transitions session to `IN_PROGRESS`, freezes server-authoritative `started_at` and `deadline_at`, and locks question set.
8. **Completes Sections**:
   - *Coding Section*: Reads problem statement, constraints, sample I/O; writes code in Monaco Editor; clicks "Run Sample Tests" (runs against public cases only); clicks "Save & Submit Code" (runs all public + hidden cases asynchronously/server-side).
   - *Psychometric Section*: Answers 40 clean, distraction-free workplace preference items with auto-save per item and clear progress bar.
9. **Submits Assessment**: Reviews section completion summary and confirms final submission (or auto-submits on server timer expiry).
10. **Confirmation**: Sees verified completion receipt with reference ID, timestamp, and clean session termination (token invalidated for re-entry).

### 5.3 Integration / API Consumer Journey (7 Steps)
1. **Credential Provisioning**: Org Admin creates a scoped API Key (`sb_live_...`) in Integration Settings (shown once, hashed via SHA-256 on server).
2. **Campaign Trigger**: External ATS calls `POST /api/v1/integrations/campaigns` (with `Idempotency-Key`) or reads an existing campaign.
3. **Candidate Enrolment**: External ATS calls `POST /api/v1/integrations/campaigns/:id/candidates` with candidate metadata and `external_candidate_id`.
4. **Invite Delivery**: Platform schedules and dispatches candidate invite (or returns invite URL if `suppress_email=true` for ATS-managed messaging).
5. **Webhook Registration**: Integrator registers `https://ats.example.com/webhooks/welhire` and receives a signing secret (`whsec_...`).
6. **Event Reception**: Integrator verifies `X-SignalBench-Signature` (HMAC-SHA256 over `timestamp.rawBody`), handles `candidate.started`, `assessment.submitted`, and `report.generated` idempotently by `event_id`.
7. **Report Retrieval**: Integrator fetches full structured scores via `GET /api/v1/integrations/reports/:campaignCandidateId` using `external_candidate_id` correlation.

---

## 6. Sitemap

```text
WelHire Test Labs Platform
├── / (Public Landing / Redirect to /app)
├── /app (Recruiter & Admin Application — Next.js App Router)
│   ├── /app/login
│   ├── /app/onboarding (Organisation setup wizard)
│   ├── /app/dashboard (KPIs, active campaigns, recent submissions)
│   ├── /app/campaigns
│   │   ├── /app/campaigns/new (Multi-step Campaign Wizard)
│   │   │   ├── Step 1: Basics & Role Metadata
│   │   │   ├── Step 2: JD Upload / Manual Entry & Skill Review
│   │   │   ├── Step 3: Assessment Config (Coding / Psychometric / Both)
│   │   │   ├── Step 4: Question Review & Test Case Verification
│   │   │   ├── Step 5: Candidate Import (Excel / Manual) & Validation
│   │   │   └── Step 6: Schedule & Dispatch Invitations
│   │   └── /app/campaigns/[campaignId]
│   │       ├── /overview (Funnel metrics & quick actions)
│   │       ├── /candidates (Roster, statuses, resend invite)
│   │       ├── /questions (Generated coding problems & WBPI config)
│   │       ├── /monitoring (Live session progress & proctoring flags)
│   │       └── /reports (Result listing & comparison)
│   │           └── /[campaignCandidateId] (Detailed Coding + Psychometric Report)
│   ├── /app/candidates (Global org candidate directory)
│   ├── /app/integrations
│   │   ├── /api-keys (API Key management & scopes)
│   │   ├── /webhooks (Webhook endpoints, signing secrets, delivery logs)
│   │   └── /docs (Embedded OpenAPI reference)
│   └── /app/settings
│       ├── /organisation (Profile, branding, retention policy)
│       └── /team (User & Role management)
├── /assess (Candidate Examination Application — Distraction-Free App)
│   ├── /assess/[inviteToken] (Invitation Landing & Expiry Gate)
│   ├── /assess/[inviteToken]/verify (Email OTP Verification)
│   ├── /assess/[inviteToken]/onboarding (Instructions & Privacy Consent)
│   ├── /assess/[inviteToken]/readiness (Browser, Camera/Mic, Screen, Network Checks)
│   ├── /assess/[inviteToken]/exam (Active Assessment Workspace)
│   │   ├── Section Nav / Overview Drawer
│   │   ├── Coding IDE View
│   │   └── Psychometric Inventory View
│   └── /assess/[inviteToken]/complete (Submission Confirmation Receipt)
└── /integrator (Reference Integrator Sandbox App — Hackathon Demo & Verification)
    ├── /integrator (ATS Simulator: configure API key + base URL)
    ├── /integrator/campaigns (Trigger campaign & enroll candidates via REST)
    ├── /integrator/webhooks (Live HMAC-verified Webhook Receiver & Inspector)
    └── /integrator/reports (Pull & render consumed assessment JSON reports)
```

---

## 7. Explicit Architectural Trade-Offs & Decisions (PRD Level)

| Decision | Choice | Alternative Rejected | Rationale |
|---|---|---|---|
| **Product Name** | **WelHire Test Labs** | Generic "Hack-a-verse App" | Commercial SaaS positioning; centralized in brand config for instant white-labeling. |
| **Psychometric Model** | Original 8-dimension **WBPI-40** (Likert + Ipsative pairs) | Copying PI word-lists or Big-5 clinical labels | Avoids IP infringement and clinical-diagnosis risk while delivering crisp 8-axis workplace insights. |
| **Score Presentation** | Strictly decoupled Coding Score & Psychometric Profile | Single blended "Candidate Fit %" | Enforces requirement that behavioural preferences are never conflated with technical competence. |
| **Candidate Auth** | Opaque Invite Token + 6-digit Email OTP | Candidate password registration | Zero friction for candidates while verifying email ownership and preventing link-forwarding abuse. |
| **Integrator App** | Dedicated `/integrator` Sandbox Consumer Portal + Public REST v1 | Curl-only docs | Gives Hackathon judges and Integration Agent a tangible UI to demonstrate live API + Webhook round-trips. |
