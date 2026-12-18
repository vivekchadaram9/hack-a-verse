# 05 — REST API Contracts & Security Threat Model

> **Base Path**: `/api/v1`  
> **Machine-Readable Contract**: [`docs/openapi.yaml`](./openapi.yaml)

---

## 1. API Conventions

- **Response Envelope**: Every endpoint returns `{ success: boolean, data?: T, error?: { code, message, details }, meta: { request_id, pagination? } }`.
- **Pagination**: Cursor or offset pagination on list endpoints (`?page=1&limit=25`, max `limit=100`), returning `meta.pagination: { page, limit, total, total_pages }`.
- **Idempotency**: Required via `Idempotency-Key` header on `POST /integrations/campaigns`, `POST /integrations/campaigns/:id/candidates`, `POST /campaigns/:id/schedule`, and `POST /candidate/sessions/submit`. Keys expire after `24h`; body mismatch for same key returns `409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`.
- **Canonical Error Codes**:
  - `UNAUTHORIZED (401)`, `FORBIDDEN (403)`, `TENANT_MISMATCH (403)`, `NOT_FOUND (404)`, `VALIDATION_ERROR (422)`, `RATE_LIMITED (429)`
  - `INVITE_EXPIRED (410)`, `INVITE_ALREADY_SUBMITTED (409)`, `OTP_INVALID (401)`, `OTP_LOCKED (429)`
  - `SESSION_DEADLINE_EXCEEDED (409)`, `SANDBOX_TIMEOUT (504)`, `WEBHOOK_SIGNATURE_INVALID (401)`

---

## 2. Endpoint Surface Summary

### 2.1 Auth & Organisation (`/api/v1/auth`, `/api/v1/org`)
| Method | Path | Auth / Role | Purpose |
|---|---|---|---|
| `POST` | `/auth/register-org` | Public | Create Organisation + initial `ORG_ADMIN` user |
| `POST` | `/auth/login` | Public | Email+password login; returns access + refresh token |
| `POST` | `/auth/refresh` | Refresh Cookie/Token | Rotate refresh token |
| `POST` | `/auth/logout` | Authenticated User | Revoke refresh session |
| `GET` | `/org/settings` | `ORG_ADMIN`, `RECRUITER` | Fetch org profile & retention policy |
| `PATCH` | `/org/settings` | `ORG_ADMIN` | Update org settings |
| `GET/POST` | `/org/users` | `ORG_ADMIN` | List / invite team members with role assignment |

### 2.2 Recruiter Campaigns, JD, Skills & Candidates (`/api/v1/campaigns`)
| Method | Path | Auth / Role | Purpose |
|---|---|---|---|
| `GET/POST` | `/campaigns` | `ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER` (GET) | List or create draft campaign |
| `GET/PATCH` | `/campaigns/:id` | Org Member | Get/update campaign basics |
| `POST` | `/campaigns/:id/jd` | `ORG_ADMIN`, `RECRUITER` | Upload PDF/DOCX/TXT (`multipart/form-data`) or raw text; triggers skill extraction |
| `PUT` | `/campaigns/:id/skills` | `ORG_ADMIN`, `RECRUITER` | Confirm edited extracted skills + manually added skills |
| `PUT` | `/campaigns/:id/configuration` | `ORG_ADMIN`, `RECRUITER` | Set `CODING` / `PSYCHOMETRIC` / `COMBINED`, duration, languages, proctoring flags |
| `POST` | `/campaigns/:id/questions/generate` | `ORG_ADMIN`, `RECRUITER` | Generate AI coding questions + auto-attach WBPI-40 if psychometric enabled |
| `GET/PATCH` | `/campaigns/:id/questions/:qId` | `ORG_ADMIN`, `RECRUITER` | Review, edit, or regenerate a coding question & test cases |
| `POST` | `/campaigns/:id/candidates/import` | `ORG_ADMIN`, `RECRUITER` | Parse `.xlsx/.csv` or JSON array; returns validated preview (`valid[]`, `errors[]`) |
| `POST` | `/campaigns/:id/candidates/confirm` | `ORG_ADMIN`, `RECRUITER` | Persist validated candidates into campaign roster |
| `POST` | `/campaigns/:id/schedule` | `ORG_ADMIN`, `RECRUITER` | Set window & dispatch invite emails (`Idempotency-Key` supported) |
| `GET` | `/campaigns/:id/monitoring` | `ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER` | Live candidate statuses & proctoring signal counts |
| `GET` | `/campaigns/:id/reports` | `ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER` | Paginated report summary list (Coding & Psychometric separated) |
| `GET` | `/campaigns/:id/reports/:ccId` | `ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER` | Full candidate report (code, test breakdown, 8-axis radar, proctoring) |
| `PATCH` | `/campaigns/:id/reports/:ccId` | `ORG_ADMIN`, `RECRUITER`, `HIRING_MANAGER` | Update `reviewer_notes` / `shortlist_status` |

### 2.3 Candidate Runtime (`/api/v1/candidate`)
| Method | Path | Auth / Role | Purpose |
|---|---|---|---|
| `GET` | `/health/probe` | Public | 1-byte latency probe (`?size=1`) for network readiness check |
| `GET` | `/candidate/invitations/:token` | Invite Token | Validate invite state, return masked email & campaign overview |
| `POST` | `/candidate/otp/request` | Invite Token | Generate & email 6-digit OTP (rate-limited: 3 req / 10m per token) |
| `POST` | `/candidate/otp/verify` | Invite Token | Verify OTP -> returns scoped `CandidateSession JWT` |
| `POST` | `/candidate/sessions/readiness` | Candidate JWT | Persist consent acceptance + browser/camera/mic/screen/network readiness results |
| `POST` | `/candidate/sessions/start` | Candidate JWT | Transition to `IN_PROGRESS`, freeze `coding_deadline_at`, return questions (**public test cases only**) + WBPI-40 items |
| `PUT` | `/candidate/sessions/coding/draft` | Candidate JWT | Autosave candidate source code draft |
| `POST` | `/candidate/sessions/coding/run-sample` | Candidate JWT | Execute code against `is_hidden = false` test cases ONLY |
| `POST` | `/candidate/sessions/coding/submit` | Candidate JWT | Enqueue full hidden+public evaluation (`202 Accepted`) |
| `GET` | `/candidate/sessions/coding/submissions/:subId` | Candidate JWT | Poll evaluation status; returns aggregate `passed_cases / total_cases` (hidden I/O masked) |
| `PUT` | `/candidate/sessions/psychometric/responses` | Candidate JWT | Upsert single or batched WBPI-40 item response + `latency_ms` |
| `POST` | `/candidate/sessions/proctoring-events` | Candidate JWT | Best-effort proctoring telemetry ingestion |
| `POST` | `/candidate/sessions/submit` | Candidate JWT | Finalize assessment (`Idempotency-Key` supported); triggers scoring, report & webhook |

### 2.4 Integration & Webhook Management (`/api/v1/integrations`)
| Method | Path | Auth / Scope | Purpose |
|---|---|---|---|
| `GET/POST/DELETE` | `/integrations/api-keys` | `ORG_ADMIN` | Manage scoped API keys |
| `GET/POST/PATCH` | `/integrations/webhooks` | `ORG_ADMIN` | Register/toggle webhook endpoints & subscribed events |
| `GET` | `/integrations/webhooks/:id/deliveries` | `ORG_ADMIN` | Inspect delivery attempts & HTTP response excerpts |
| `POST` | `/integrations/webhooks/deliveries/:delId/replay` | `ORG_ADMIN` | Replay failed/dead-letter webhook delivery |
| `POST` | `/integrations/campaigns` | `API_CONSUMER` (`campaigns:write`) | Programmatically create & configure a campaign |
| `POST` | `/integrations/campaigns/:id/candidates` | `API_CONSUMER` (`candidates:write`) | Enroll external candidate(s) & optionally suppress email (`return invite_url`) |
| `GET` | `/integrations/reports/:campaignCandidateId` | `API_CONSUMER` (`reports:read`) | Retrieve structured JSON report with `external_candidate_id` |

### 2.5 Webhook Event Contract
Headers sent on every webhook `POST`:
- `Content-Type: application/json`
- `X-SignalBench-Event: report.generated`
- `X-SignalBench-Event-Id: evt_01J...`
- `X-SignalBench-Timestamp: 1797577200` (Unix epoch seconds)
- `X-SignalBench-Signature: t=1797577200,v1=<hex_hmac_sha256>` where HMAC input is `${timestamp}.${rawBody}`

Subscribed Event Types:
- `candidate.invited`
- `candidate.started`
- `assessment.submitted`
- `report.generated`

---

## 3. Security Architecture & STRIDE Threat Model

### 3.1 Core Non-Negotiable Invariants
1. **Hidden Test Case Isolation**: Candidate DTO serializers MUST project `TestCase` with `WHERE is_hidden = false`. Hidden inputs/expected outputs/stderr from hidden failures are **never** serialized to candidate endpoints.
2. **Server-Authoritative Timing & Scoring**: Client timers are strictly cosmetic. `coding_deadline_at` is computed on the server on `/sessions/start` and enforced on `/coding/submit` (with a `15s` network grace window). Browser-computed scores are ignored and rejected.
3. **Tenant Isolation**: `organisation_id` is derived exclusively from verified JWT/API Key claims, never from request parameters, and reinforced on every Mongoose query/aggregation via `tenantIsolationPlugin`.

### 3.2 Security Controls Matrix
- **Email OTP Security**: 6-digit CSPRNG (`crypto.randomInt`), stored as SHA-256/Argon2 hash in Redis with `600s` TTL, max `5` verification failures -> `15m` lockout, resend cooldown `60s`.
- **Session & Token Security**: Invite tokens are 256-bit `crypto.randomBytes(32)` URL-safe strings stored as SHA-256 hashes in DB (`invite_token_hash`). Recruiter JWTs use short `15m` access TTL + `HttpOnly; Secure; SameSite=Lax` refresh cookies with rotation & reuse detection.
- **CSRF & XSS**: Cookie-auth routes enforce `SameSite=Lax` + Origin header verification (and double-submit CSRF token if cross-origin cookies used). All user/JD markdown rendered in React via sanitized markdown AST (`rehype-sanitize`, no raw `dangerouslySetInnerHTML`). Strict CSP headers.
- **NoSQL Injection Prevention**: Strict Zod `.strict()` DTO validation on every endpoint; reject/strip keys starting with `$` or containing `.` (dots); `sanitizeFilter` enabled on Mongoose; never pass raw `req.body` directly into `$where` or `$expr`.
- **File Upload Validation**: Magic-byte verification (`file-type`), max `5MB` size, extension allowlist (`.pdf`, `.docx`, `.txt`, `.xlsx`, `.csv`), sanitized filenames, stored outside web root.
- **Code Execution Isolation**: Judge0/Docker workers execute with `--network=none`, read-only rootfs, `--cpus=0.5`, `--memory=256m`, `--pids-limit=64`, `5s` hard wall-clock kill.
- **Webhook Security**: Endpoint URLs validated against SSRF blocklist (reject `127.0.0.1`, `10.0.0.0/8`, `169.254.169.254`, `::1`, private DNS in production). Payloads signed with HMAC-SHA256 + timestamp replay protection (`±300s` tolerance).
- **PII & Data Retention**: `signing_secret` and provider keys encrypted at rest (AES-256-GCM). Scheduled retention job purges/anonymizes candidate PII past `organisations.data_retention_days`. Append-only `audit_logs` captures all admin, key, invite, and report access events.

### 3.3 STRIDE Threat Matrix
| Threat | Attack Vector | Mitigation |
|---|---|---|
| **Spoofing** | Candidate forwards invite link or guesses OTP | Invite token (256-bit) + Email OTP to invited address + 5-attempt lockout + IP/UA logging |
| **Tampering** | Candidate modifies client timer or submits forged score JSON | Server `coding_deadline_at` enforcement; sandbox runs server-side; client score fields rejected by Zod `.strict()` |
| **Repudiation** | Recruiter denies revoking key or candidate denies consent | Immutable `audit_logs` + `consent_accepted_at` timestamp + IP/UA snapshot |
| **Info Disclosure** | Cross-tenant IDOR on `/campaigns/:id` or leaking hidden test cases | Tenant-scoped `organisation_id` via `tenantIsolationPlugin` + DTO hidden-test projection |
| **DoS / Abuse** | Infinite loop in coding submission or OTP/LLM flooding | Sandbox CPU/Mem/PID/wall-clock caps + Redis rate limits per IP/token/org |
| **Elevation of Privilege** | `HIRING_MANAGER` calling `POST /integrations/api-keys` or `Candidate` calling recruiter APIs | Distinct JWT audience (`aud: recruiter` vs `aud: candidate`) + explicit RBAC permission guard |
