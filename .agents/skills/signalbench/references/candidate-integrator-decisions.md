# WelHire Test Labs — Implementation Decisions for Candidate & Integrator Applications

> **Mandatory Engineering Contract**: Any agent implementing `apps/candidate` (`/assess`) or `apps/integrator` (`/integrator` + `/app/integrations/*`) MUST adhere to these architectural, UX, security, and state-machine decisions without deviation.

---

## PART 1 — CANDIDATE APPLICATION DECISIONS (`apps/candidate`)

### 1. Invitation Token & Email OTP Lifecycle
1. **Opaque Invite Tokens**: Treat `:inviteToken` strictly as an opaque lookup key (`GET /api/v1/candidate/invitations/:token`). Never parse candidate PII from the URL or JWT before OTP verification.
2. **Terminal Invite States**: Render dedicated, reassuring static screens (no OTP form) when the API returns:
   - `410 INVITE_EXPIRED` -> Show expiry timestamp & recruiter contact guidance.
   - `409 INVITE_ALREADY_SUBMITTED` -> Show completion acknowledgment; never allow re-entry.
3. **Email OTP Rules**:
   - Display only the server-masked email (`j***@company.com`).
   - Enforce a **60-second UI resend cooldown** matching backend rate limits (`3 requests / 10 min`).
   - Lockout (`429 OTP_LOCKED`) after 5 invalid attempts -> show clear countdown until unlock.
   - Store the returned `CandidateSession JWT` in **memory + `sessionStorage`** (tab-scoped, never `localStorage` or cross-site cookies) so refreshing the tab preserves the active session while closing/completing clears it cleanly.

### 2. Privacy Notice, Consent & Psychometric Ethical Disclosure
1. **Dynamic Consent Checkboxes**: Render proctoring disclosure checkboxes dynamically from `AssessmentConfiguration` flags (`enable_camera_proctoring`, `enable_mic_check`, `enable_screen_share`, `enable_tab_monitoring`). Never ask consent for disabled sensors.
2. **Non-Diagnostic Psychometric Notice**: When `assessment_type` is `PSYCHOMETRIC` or `COMBINED`, explicitly inform the candidate before starting: *"This workplace behavioural inventory explores work-style preferences. There are no right or wrong answers, and results are never clinical diagnoses."*
3. **Consent Gate**: `POST /api/v1/candidate/sessions/readiness` cannot be submitted until `consent_accepted === true`.

### 3. Hardware, Browser & Network Readiness Checks
1. **Standard Device Detection**: Detect browser, OS, and viewport category using a single shared utility (`src/lib/deviceCheck.ts`) based on `navigator.userAgentData` / structured parser—no ad-hoc regexes scattered across components.
   - If `assessment_type` includes `CODING` and viewport width `< 1024px` (or mobile/tablet), block start with a clear **"Desktop Browser Required (`>= 1024px`)"** gate.
   - If `PSYCHOMETRIC` only, allow mobile/tablet viewports cleanly.
2. **Camera & Microphone Check (Conditional on Config)**:
   - Reuse existing `MediaStream` tracks across route transitions (`checkMediaPermissions(existingStream)`). Never invoke `getUserMedia` repeatedly if a live stream already exists.
   - Enforce 3-tier front-camera fallback: `facingMode: { exact: 'user' }` -> `facingMode: 'user'` -> unconstrained desktop fallback.
   - If `enable_mic_check` is true, render a live Web Audio API RMS volume bar so the candidate can verify input visually.
3. **Screen-Share Permission (Conditional on `enable_screen_share`)**:
   - Call `navigator.mediaDevices.getDisplayMedia({ video: true })`.
   - Attach an `ended` listener to `videoTrack`: if the candidate clicks "Stop Sharing" mid-exam, log `SCREEN_SHARE_ENDED` proctoring event and show a non-destructive pause/re-share modal rather than crashing the IDE.
4. **Bandwidth-Safe Network Probe**:
   - Run 3 sequential probes against `GET /api/v1/health/probe?size=1` (1-byte payload). **Never** download large MB test files over candidate connections.
   - Classify latency (`< 150ms` Optimal, `150–400ms` Fair, `> 400ms` Unstable warning — warn but do not hard-block unless offline).

### 4. Server-Authoritative Timing & Refresh Resilience
1. **Session Start Lock**: Clicking "Start Assessment" calls `POST /api/v1/candidate/sessions/start`, which returns server-computed `coding_deadline_at` (UTC ISO-8601) and locks the question set.
2. **Drift-Free Countdown**: Compute remaining seconds from `Date.parse(coding_deadline_at) - (Date.now() + serverClockOffsetMs)`. Re-sync `serverClockOffsetMs` every `30s` and on `visibilitychange`.
3. **Refresh & Reconnect Recovery**:
   - On page reload mid-exam, restore `CandidateSession JWT` from `sessionStorage` and re-fetch session state before mounting Monaco Editor.
   - Persist coding drafts immediately to `localStorage` (`sb_draft_${sessionId}_${questionId}_${language}`) and debounce `PUT /api/v1/candidate/sessions/coding/draft` every `5s`.
   - On network outage, show a non-blocking banner (`"Connection lost — edits saved locally; retrying…"`). Never discard candidate code.

### 5. Coding IDE & Hidden Test Case Isolation
1. **Zero Hidden Case Assumptions**: The API will NEVER return hidden test case inputs, expected outputs, or hidden stderr. The UI must render:
   - Full Input / Expected / Actual / Diff for **Public Sample Cases** (`Run Sample Tests`).
   - Aggregate pass counter (`Passed 7 / 8 test cases`) + lock badge (`"6 hidden evaluation cases"`), never expecting hidden test details on the client.
2. **Server-Authoritative Submit Flow**:
   - `POST /api/v1/candidate/sessions/coding/submit` returns `202 Accepted` with `submission_id`.
   - Poll `GET /api/v1/candidate/sessions/coding/submissions/:subId` every `1.5s` (exponential backoff after 10s, timeout banner after 30s) until `status === 'COMPLETED' | 'SYSTEM_ERROR'`.
   - Never calculate or display a final percentage score inside the Candidate IDE; show only sample results and aggregate submission status.
3. **Reset Starter Confirmation**: Clicking "Reset Code" requires an inline confirmation modal so candidates do not wipe work accidentally.

### 6. Psychometric WBPI-40 Execution Rules
1. **Untimed Calm UX**: Do not show an aggressive red countdown timer on the Psychometric section; show calm progress (`Item 14 of 40`) and optional soft pacing note.
2. **Item Types**: Support both 5-point Likert (`1` Strongly Disagree .. `5` Strongly Agree) and Forced-Choice Pairs (`Statement A` vs `Statement B`).
3. **Latency Telemetry & Autosave**: Measure `latency_ms` from item render to selection and upsert immediately via `PUT /api/v1/candidate/sessions/psychometric/responses` with optimistic UI + retry queue on transient failure.
4. **Honest Navigation**: Allow moving Backward/Forward across items before final exam submission, highlighting any unanswered items in the Section Overview before confirming submit.

### 7. Best-Effort Proctoring Telemetry
- Batch `TAB_SWITCH`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, and `PASTE_BURST` (`> 200` chars pasted at once) to `POST /api/v1/candidate/sessions/proctoring-events`.
- **Resilience Invariant**: Proctoring telemetry MUST wrap network calls in `try/catch` and resolve silently on failure (`best-effort`). A blocked analytics/telemetry request must NEVER crash or freeze the candidate exam.

### 8. Final Submission & Session Cleanup
- Send `POST /api/v1/candidate/sessions/submit` with `Idempotency-Key: submit-${sessionId}`.
- On `200 OK`: clear `sessionStorage` JWT, purge `sb_draft_${sessionId}_*` keys from `localStorage`, stop active camera/mic/screen `MediaStream` tracks cleanly (`track.stop()`), and route to `/assess/:inviteToken/complete` (a public, unauthenticated receipt route).

---

## PART 2 — INTEGRATOR APPLICATION & API/WEBHOOK DECISIONS (`apps/integrator` & Integration Layer)

### 1. API Key Credential Hygiene
1. **Scoped Keys Only**: Every integration call uses `X-API-Key: sb_live_<prefix>_<secret>`.
2. **No Hardcoded Secrets**: Never commit API keys or webhook secrets in source code. In `/integrator`, accept credentials via runtime form state (`sessionStorage` only) or `.env.local` server routes.
3. **One-Time Secret Reveal**: In Recruiter API Key / Webhook creation UIs, display the raw `sb_live_...` key or `whsec_...` signing secret **once** inside a copy modal; thereafter show only `key_prefix` + last 4 characters.

### 2. Idempotent Write Triggers & External Correlation
1. **Mandatory `Idempotency-Key`**: Every programmatic `POST /api/v1/integrations/campaigns` and `POST /api/v1/integrations/campaigns/:id/candidates` call from `/integrator` must generate and attach a deterministic UUID `Idempotency-Key` per user action (reused on retry, regenerated on new payload).
2. **`external_candidate_id` Mapping**: Always pass and persist the ATS's `external_candidate_id` when enrolling candidates, and display it alongside `campaign_candidate_id` in report views so ATS correlation is demonstrated end-to-end.
3. **`suppress_email` Support**: Support both modes in Integrator UI:
   - `suppress_email: false` -> SignalBench emails candidate directly.
   - `suppress_email: true` -> SignalBench returns `invite_url` synchronously for the ATS to embed in its own candidate portal/email.

### 3. Webhook Signature Verification (Exact Cryptographic Contract)
In `apps/integrator/src/app/api/webhook-sink/route.ts` (and any server-side consumer):
1. **Read Raw Body First**: Read the exact raw UTF-8 request body (`const rawBody = await req.text()`) **before** calling `JSON.parse(rawBody)`. Never re-serialize a parsed object to verify HMAC!
2. **Parse Signature Header**: Header `X-SignalBench-Signature` has format `t=<unix_seconds>,v1=<hex_hmac_sha256>`.
3. **Replay Protection**: Verify `Math.abs(Math.floor(Date.now() / 1000) - Number(t)) <= 300` (5-minute window). Reject stale timestamps with `401`.
4. **Constant-Time Verification**:
   - Compute `expected = crypto.createHmac('sha256', webhookSecret).update(`${t}.${rawBody}`).digest('hex')`.
   - Compare `expected` and `v1` using `crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1, 'hex'))` (after checking equal byte length).
5. **Fast-Ack & Idempotent Deduplication**:
   - Check `X-SignalBench-Event-Id` against seen event IDs; if duplicate, return `200 OK` `{ deduplicated: true }` immediately without re-processing side effects.
   - Persist raw headers, verification status (`VERIFIED` / `INVALID_SIGNATURE`), latency, and JSON payload, and return `200 OK` within `< 200ms`.

### 4. SSRF & Webhook Delivery Safety
- Backend webhook registration (`POST /api/v1/integrations/webhooks`) rejects non-HTTPS URLs in production (allowing `http://localhost` / Docker service names **only** when `NODE_ENV=development` or `ALLOW_LOCAL_WEBHOOKS=true` for hackathon demos) and blocks cloud metadata IPs (`169.254.169.254`).
- Delivery workers enforce a `5s` HTTP request timeout and never follow `3xx` redirects blindly to internal IPs.

### 5. Decoupled Report Consumption & Ethical Rendering
- When `/integrator` fetches `GET /api/v1/integrations/reports/:campaignCandidateId` (triggered manually or automatically upon receiving `report.generated`):
  - Render `coding_evaluation` and `psychometric_profile` in **strictly separated visual panels**.
  - Never compute or display an aggregated "Coding + Psychometric Match %" in the integrator UI.
  - Preserve and display the `psychometric_profile.disclaimer` verbatim beneath the 8-dimension behavioural chart.
