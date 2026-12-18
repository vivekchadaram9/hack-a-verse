# 06 — Hackathon Delivery Strategy, Task Breakdown & Agent Integration Contracts

---

## 1. Hackathon P0 / P1 / P2 Delivery Matrix

### P0 — Essential Working MVP (Demo Must-Have)
Must demonstrate **both** end-to-end flows live:
1. **Recruiter -> Coding + Psychometric Setup**:
   - Org signup/login -> Create Campaign -> Paste or Upload JD -> AI Skill Extraction (with deterministic fallback) -> Edit/Add skills -> Choose `BOTH` (Coding + Psychometric) -> Generate Coding Question (with public + hidden test cases) -> Import Candidate Excel/CSV (or manual entry) -> Schedule & Send Invite Emails (Mailhog / SMTP).
2. **Candidate -> Exam Execution**:
   - Open unique invite link -> Email OTP verify -> Privacy Consent + Readiness Checks (Browser, Camera/Mic/Screen optional by config, 1-byte latency probe) -> Coding IDE (`Run Sample` vs `Submit Code` evaluated via isolated Sandbox) -> WBPI-40 Psychometric Inventory -> Final Submit & Receipt.
3. **Reporting & Webhook Delivery**:
   - Decoupled Coding + Psychometric Report rendered in Recruiter App -> `report.generated` HMAC-SHA256 webhook delivered and verified live in Integrator App (`/integrator`).

### P1 — High-Impact Hackathon Polish
- Inline coding question editing & regeneration.
- Live monitoring dashboard polling with proctoring flag timeline.
- Printable/PDF report export & Hiring Manager shortlist notes.
- Webhook manual replay button + delivery latency charts.

### P2 — Commercial SaaS Roadmap
- OIDC/SAML Enterprise SSO & SCIM.
- Adaptive Coding difficulty & multi-file project sandboxes.
- Continuous GPU webcam/gaze proctoring pipeline & ATS marketplace connectors (Greenhouse, Lever, Keka).

---

## 2. Three-Track Agent Ownership Boundaries

To allow **parallel, zero-blocking execution** across the Lead Architect / Core Agent and the **two engineering agents** (Candidate Agent + Integrator Agent), ownership is partitioned strictly by directory and API boundary:

| Track | Owner | Owned Directories | Primary Responsibilities |
|---|---|---|---|
| **Track 1: Core Backend & Recruiter Platform** | Lead / Platform Agent | `apps/api/**`, `apps/recruiter/**`, `packages/contracts/**`, `packages/psychometric-engine/**`, `packages/ui/**`, `docker-compose.yml` | MongoDB Atlas + Mongoose schemas & `tenantIsolationPlugin`, Auth/RBAC, JD Parser, LLM Question Gen, Sandbox Worker, WBPI-40 Engine, Outbox Webhook Worker, Recruiter Wizard & Reports |
| **Track 2: Candidate Examination App** | **Engineering Agent A (Candidate App)** | `apps/candidate/**` (+ candidate-specific UI components) | Invite landing, Email OTP flow, Instructions & Privacy consent, Readiness checks (Browser, Cam/Mic, Screen, 1-byte probe), Monaco Coding IDE, WBPI-40 UI, Proctoring telemetry batcher, Submission receipt |
| **Track 3: Integrator App & Public Consumer Flows** | **Engineering Agent B (Integrator App)** | `apps/integrator/**` (+ Recruiter `/app/integrations/*` views if delegated, & Webhook Sink / ATS Simulator) | API Key config UI, External Campaign & Candidate trigger console, Live HMAC-SHA256 Webhook Receiver (`/api/integrator/webhook-sink`), Delivery Inspector, Consumed JSON + Visual Report viewer |

### Shared Immutable Contracts (Change Control Rule)
1. **`packages/contracts`** + **`docs/openapi.yaml`**: Only modified via coordinated contract updates; Agents A and B import Zod schemas & TypeScript DTOs from `@signalbench/contracts`.
2. **Design Tokens (`packages/ui`)**: Agents A and B MUST consume `@signalbench/ui` CSS variables and primitives adhering to `.agents/skills/signalbench/references/branding.md`.
3. **Behavioral Guardrails**: Agents A and B MUST obey `.agents/skills/signalbench/references/candidate-integrator-decisions.md`.

---

## 3. Integration Contract for Engineering Agent A (Candidate Application)

### 3.1 Base Configuration
- **App Route**: `http://localhost:3002` (proxied at `/assess/:inviteToken` in production Nginx).
- **API Base**: `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:4000/api/v1`).
- **Auth Header**: `Authorization: Bearer <candidate_session_jwt>` (stored in memory / `sessionStorage`, **never** `localStorage` across tabs; cleared on submission).

### 3.2 Mandatory API Handshake Sequence
1. `GET /api/v1/candidate/invitations/:token` -> Renders campaign metadata & masked email. Handle `410 INVITE_EXPIRED` and `409 INVITE_ALREADY_SUBMITTED` with dedicated static recovery views.
2. `POST /api/v1/candidate/otp/request` -> `{ invite_token }`. Enforce 60s UI resend cooldown.
3. `POST /api/v1/candidate/otp/verify` -> `{ invite_token, otp_code }` -> Stores returned `access_token` (`CandidateSession JWT`).
4. `POST /api/v1/candidate/sessions/readiness` -> Sends `{ consent_accepted: true, device_info, readiness_checks }`.
5. `POST /api/v1/candidate/sessions/start` -> Receives `{ session_id, coding_deadline_at, assessment_type, coding_questions[], psychometric_items[] }`.
6. **Coding Loop**:
   - `PUT /api/v1/candidate/sessions/coding/draft` (debounced `5s` + `localStorage` key `sb_draft_${sessionId}_${questionId}`).
   - `POST /api/v1/candidate/sessions/coding/run-sample` (synchronous sample cases only).
   - `POST /api/v1/candidate/sessions/coding/submit` -> `202` -> poll `GET /api/v1/candidate/sessions/coding/submissions/:subId` every `1.5s` until `COMPLETED`.
7. **Psychometric Loop**:
   - `PUT /api/v1/candidate/sessions/psychometric/responses` -> Immediate upsert with `latency_ms`.
8. **Proctoring Telemetry**:
   - `POST /api/v1/candidate/sessions/proctoring-events` -> Best-effort (`catch` & ignore network errors; never interrupt exam!).
9. **Final Submit**:
   - `POST /api/v1/candidate/sessions/submit` with `Idempotency-Key: submit-${sessionId}`. Clear local drafts & tokens on `200 OK` and navigate to `/assess/:token/complete`.

### 3.3 Mockability Contract for Parallel Development
Until Track 1's live backend is running, Agent A may run against a local MSW/Next.js mock adapter implementing the exact JSON shapes in `docs/openapi.yaml`, controlled by `NEXT_PUBLIC_USE_MOCKS=false|true`.

---

## 4. Integration Contract for Engineering Agent B (Integrator Application)

### 4.1 Base Configuration
- **App Route**: `http://localhost:3003` (proxied at `/integrator` in production Nginx).
- **Auth Header to SignalBench**: `X-API-Key: sb_live_...` (never hardcoded in repo; entered in UI or `.env.local`).

### 4.2 Mandatory API & Webhook Contracts
1. **Trigger Campaign**: `POST /api/v1/integrations/campaigns` with `Idempotency-Key` -> returns `campaign_id`.
2. **Enroll Candidates**: `POST /api/v1/integrations/campaigns/:campaignId/candidates` with `Idempotency-Key` and `external_candidate_id` -> returns `{ enrolled: [{ campaign_candidate_id, external_candidate_id, invite_url }] }`.
3. **Webhook Sink Endpoint** (implemented inside `apps/integrator/src/app/api/webhook-sink/route.ts`):
   - Reads **raw body bytes** (`await req.text()`) **before** `JSON.parse()` so HMAC signature verification matches byte-for-byte.
   - Parses `X-SignalBench-Signature` (`t=<ts>,v1=<sig>`).
   - Rejects timestamps outside `±300s` (`401`).
   - Computes `HMAC-SHA256(webhookSecret, "${t}.${rawBody}")` and compares via `crypto.timingSafeEqual`.
   - Deduplicates events idempotently by `X-SignalBench-Event-Id`.
   - Returns `200 OK` within `< 200ms` (persists event to in-memory/SQLite/Redis inspector store for live UI display).
4. **Pull Full Report**: On receiving `report.generated`, calls `GET /api/v1/integrations/reports/:campaignCandidateId` with `X-API-Key` and renders **Coding Evaluation** and **Psychometric Profile** in two strictly separated panels with the non-diagnostic disclaimer preserved.

---

## 5. Development Task Breakdown (Sprint / Hackathon Order)

1. **Milestone 1 (Foundation)**: Init pnpm + Turborepo, `docker-compose.yml` (Redis, Judge0, MinIO, Mailhog + optional local Mongo Replica Set), MongoDB Atlas connection + `docs/mongo-schema.js` + Mongoose models & `tenantIsolationPlugin` + seed (WBPI-40 + sample Org/Recruiter), `packages/contracts`, `packages/ui`.
2. **Milestone 2 (Core + Recruiter)**: Auth/RBAC, Campaign Wizard, JD Upload + LLM Skill Extraction, Question Gen + Sandbox Reference Check, Excel Import, Scheduling + Email Worker.
3. **Milestone 3 (Candidate App — Agent A)**: Invite/OTP, Consent & Readiness Checks, Monaco Coding IDE + Sample/Submit polling, WBPI-40 UI, Proctoring telemetry, Final Submit.
4. **Milestone 4 (Reporting & Integrator — Agent B + Core)**: Psychometric scoring + Report generator, Webhook Outbox + HMAC Worker, Integrator Portal (`/integrator`) with live Webhook Sink & Report Inspector.
5. **Milestone 5 (E2E Verification)**: Cross-tenant isolation tests, hidden test-case redaction check, Playwright full-journey demo rehearsal.
