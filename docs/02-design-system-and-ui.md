# 02 — Design System, Wireframes & UI/UX Specifications

> **Applies To**: Recruiter Portal (`/app`), Candidate Examination App (`/assess`), Reference Integrator Portal (`/integrator`)  
> **Brand Reference**: See [`.agents/skills/signalbench/references/branding.md`](../.agents/skills/signalbench/references/branding.md) for canonical visual identity rules. The product brand is **WelHire Test Labs**.

---

## 1. Visual Experience Philosophy

WelHire Test Labs operates two visually cohesive yet functionally distinct environments sharing one underlying design token system:

1. **Recruiter & Integrator Surface (Enterprise Precision)**:
   - Inspired by modern high-craft B2B tools (Linear, Stripe Dashboard, Equip Test Labs).
   - Crisp `#F8FAFC` canvas, `#FFFFFF` elevated cards with `1px solid #E2E8F0` hairlines, restrained Deep Indigo `#1E296B` authority, Electric Violet `#6D5DFC` AI/action accents, and dense yet breathable data tables.
2. **Candidate Surface (Calm, Distraction-Free Trust)**:
   - Zero marketing noise, zero sidebar clutter, generous whitespace.
   - Light mode default for Psychometric & Onboarding (`#FFFFFF` / `#F8FAFC`) to minimize eye strain and convey institutional trust.
   - **Adaptive IDE Dark Surface (`#0B1020`)** available specifically inside the Coding Editor pane (toggleable light/dark for candidate comfort) with strict visual focus on the problem statement, Monaco editor, and test runner output.

---

## 2. Design Tokens (Figma-Ready JSON + CSS Variables)

### 2.1 Semantic Color Tokens
| Token | Hex | HSL | Usage |
|---|---|---|---|
| `--sb-brand-primary` | `#1E296B` | `231°, 56%, 27%` | Primary brand mark, active nav, primary headers |
| `--sb-brand-primary-hover` | `#161F54` | `231°, 58%, 21%` | Primary button hover |
| `--sb-brand-accent` | `#6D5DFC` | `246°, 96%, 68%` | Interactive CTAs, AI extraction highlights, focus rings |
| `--sb-brand-signal` | `#10B981` | `160°, 84%, 39%` | Verified readiness, passed tests, healthy webhooks |
| `--sb-bg-canvas` | `#F8FAFC` | `210°, 40%, 98%` | App background canvas |
| `--sb-bg-surface` | `#FFFFFF` | `0°, 0%, 100%` | Cards, modals, tables |
| `--sb-bg-subtle` | `#F1F5F9` | `210°, 40%, 96%` | Table headers, secondary panels, code inline chips |
| `--sb-bg-ide-dark` | `#0B1020` | `226°, 49%, 8%` | Coding IDE dark mode & dark atmospheric banners |
| `--sb-text-primary` | `#0F172A` | `222°, 47%, 11%` | Primary copy (contrast ratio > 15:1 on white) |
| `--sb-text-secondary` | `#475569` | `215°, 19%, 35%` | Labels, metadata, helper descriptions (> 7:1 on white) |
| `--sb-text-muted` | `#64748B` | `215°, 16%, 47%` | Placeholders, timestamps (> 4.6:1 on white — WCAG AA) |
| `--sb-border-default` | `#E2E8F0` | `214°, 32%, 91%` | Card borders, dividers |
| `--sb-border-focus` | `#6D5DFC` | `246°, 96%, 68%` | Keyboard focus ring (`2px` outer + `2px` offset) |
| `--sb-status-success` | `#059669` | `161°, 94%, 30%` | Pass, Delivered, Completed |
| `--sb-status-warning` | `#D97706` | `38°, 92%, 44%` | Expiring soon, Partial pass, Proctoring flag |
| `--sb-status-danger` | `#DC2626` | `0°, 72%, 51%` | Failed tests, Delivery failure, Terminated |
| `--sb-status-info` | `#2563EB` | `221°, 83%, 53%` | In progress, Scheduled, Webhook pending |

### 2.2 Typography, Spacing & Radius Tokens (Figma Tokens Studio Format)
```json
{
  "typography": {
    "fontFamily": {
      "display": "Plus Jakarta Sans, Inter, sans-serif",
      "sans": "Inter, system-ui, -apple-system, sans-serif",
      "mono": "JetBrains Mono, Fira Code, monospace"
    },
    "scale": {
      "display-lg": { "size": "30px", "lineHeight": "38px", "weight": "700", "tracking": "-0.02em" },
      "h1": { "size": "24px", "lineHeight": "32px", "weight": "700", "tracking": "-0.015em" },
      "h2": { "size": "18px", "lineHeight": "26px", "weight": "600", "tracking": "-0.01em" },
      "h3": { "size": "15px", "lineHeight": "22px", "weight": "600" },
      "body": { "size": "14px", "lineHeight": "20px", "weight": "400" },
      "caption": { "size": "12px", "lineHeight": "16px", "weight": "500" },
      "code": { "size": "13px", "lineHeight": "20px", "weight": "400" }
    }
  },
  "spacing": {
    "1": "4px", "2": "8px", "3": "12px", "4": "16px",
    "5": "20px", "6": "24px", "8": "32px", "10": "40px", "12": "48px"
  },
  "radius": {
    "sm": "6px", "md": "8px", "lg": "12px", "xl": "16px", "full": "9999px"
  },
  "shadow": {
    "xs": "0 1px 2px rgba(15, 23, 42, 0.05)",
    "sm": "0 1px 3px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04)",
    "md": "0 4px 12px rgba(15, 23, 42, 0.08)",
    "glow-accent": "0 0 0 3px rgba(109, 93, 252, 0.22)"
  }
}
```

---

## 3. Reusable Component Library & Variants

Structured for Figma Page `02 - Components` and React `packages/ui`:

| Component | Variants | Key Props / States |
|---|---|---|
| `Button` | `primary`, `secondary`, `ghost`, `danger`, `accent` | `size (sm/md/lg)`, `loading`, `disabled`, `leftIcon` |
| `Badge / StatusPill` | `neutral`, `info`, `success`, `warning`, `danger`, `ai` | Dot indicator + tabular text (`INVITED`, `SUBMITTED`, `DELIVERED`) |
| `SkillChip` | `extracted`, `manual`, `must-have`, `nice-to-have` | Removable `×`, toggle priority, confidence tooltip |
| `DataTable` | `compact`, `comfortable` | Sortable headers, row selection, sticky header, empty/skeleton states |
| `WizardStepper` | `horizontal-top`, `vertical-rail` | `completed`, `current`, `upcoming`, `error` |
| `KPIStatCard` | `default`, `trend-up`, `trend-down` | Metric value (`tabular-nums`), label, delta badge |
| `CodeEditorPane` | `split-horizontal`, `split-vertical` | Language selector, theme toggle, Reset Starter, Run Sample, Submit |
| `TestCaseResultCard` | `public-pass`, `public-fail`, `hidden-locked` | Input/Expected/Actual diff for public; lock badge + count only for hidden |
| `PsychometricItemCard` | `likert-5`, `forced-choice-pair` | Keyboard `1–5` / `A–B` selection, saved indicator, neutral framing |
| `BehavioralRadarChart` | `8-axis-spectrum` | Recharts/SVG 8-dimension radar + horizontal bipolar pole bars |
| `ReadinessCheckRow` | `pending`, `checking`, `passed`, `warning`, `blocked` | Retry button, diagnostic detail, remediation tip |
| `JsonPayloadInspector` | `collapsible`, `diff` | Copy JSON, syntax-highlighted monospace, HMAC signature verify badge |

---

## 4. Low-Fidelity Wireframes

### 4.1 Recruiter Campaign Creation Wizard (Step 2: JD & Skill Review)
```text
+-----------------------------------------------------------------------+
| [WelHire Test Labs]  Campaigns > New Campaign            [Save Draft] [Exit]|
+-----------------------------------------------------------------------+
| (1) Basics -> [2] JD & Skills -> (3) Config -> (4) Qs -> (5) Cands    |
+-----------------------------------------------------------------------+
| +-------------------------------+ +---------------------------------+ |
| | JOB DESCRIPTION SOURCE        | | EXTRACTED SKILLS (AI + MANUAL)  | |
| | [Upload PDF/DOCX] [Paste Text]| |                                 | |
| | +---------------------------+ | | Must-Have Skills:               | |
| | | Senior Backend Engineer   | | | [TypeScript x] [Node.js x]      | |
| | | Must know PostgreSQL...   | | | [PostgreSQL x] [System Design x]| |
| | +---------------------------+ | |                                 | |
| | [Re-extract Skills]           | | Nice-to-Have:                   | |
| |                               | | [Redis x] [Docker x]            | |
| | Detected Seniority: [Senior v]| |                                 | |
| | Suggested Track: [Both      v]| | + Add custom skill: [_______][+]| |
| +-------------------------------+ +---------------------------------+ |
|                                                [Back]  [Save & Next ->]|
+-----------------------------------------------------------------------+
```

### 4.2 Candidate Coding Examination Interface (`/assess/:token/exam`)
```text
+-----------------------------------------------------------------------+
| WelHire Test Labs  | Senior Backend Campaign | [Q1: Coding] [Q2: Psych] | 44:12 | [Finish Exam]
+-----------------------------------------------------------------------+
| PROBLEM DESCRIPTION (40%)        | CODE EDITOR — MONACO (60%)         |
|----------------------------------|------------------------------------|
| 1. Rate Limiter Window           | Lang: [TypeScript v] [Theme] [Reset]
| Difficulty: Medium | 35 pts      |------------------------------------|
|                                  | 1  export function allowRequest(   |
| Given timestamps of requests...  | 2    timestamps: number[],         |
|                                  | 3    limit: number                 |
| Constraints:                     | 4  ): boolean[] {                  |
| - 1 <= n <= 10^5                 | 5    // your code here             |
|                                  | 6  }                               |
| Sample Case 1:                   |------------------------------------|
| Input: [1,2,3,10], limit=2       | CONSOLE / TEST RESULTS             |
| Output: [true,true,false,true]   | [Sample 1: PASS] [Sample 2: FAIL]  |
|                                  | Hidden Cases: 6 (evaluated on submit)
|                                  | [Run Sample Tests]  [Submit Code]  |
+-----------------------------------------------------------------------+
| Camera: [ON]  Screen: [SHARING]  Saved 2s ago            Help & Rules |
+-----------------------------------------------------------------------+
```

### 4.3 Candidate Psychometric Interface
```text
+-----------------------------------------------------------------------+
| WelHire Test Labs  | Workplace Style Profile | Progress: 14 / 40   [No Timer]
+-----------------------------------------------------------------------+
|                                                                       |
|        +-----------------------------------------------------+        |
|        |  Item 14 of 40                                      |        |
|        |                                                     |        |
|        |  "When project requirements shift mid-sprint, I     |        |
|        |   prefer to clarify every rule before acting."      |        |
|        |                                                     |        |
|        |  (1) Strongly Disagree                              |        |
|        |  (2) Disagree                                       |        |
|        |  (3) Neutral / Depends on Context                   |        |
|        |  (4) Agree                                          |        |
|        |  (5) Strongly Agree                                 |        |
|        |                                                     |        |
|        |  [<- Previous]                  [Save & Next ->]    |        |
|        +-----------------------------------------------------+        |
|                                                                       |
|   Note: This section captures workplace preferences, not right/wrong  |
|   answers. Responses are not clinical diagnoses.                      |
+-----------------------------------------------------------------------+
```

---

## 5. High-Fidelity Screen Specifications

### 5.1 Recruiter Application (19 Screens)
1. **Login (`/app/login`)**: Centered `420px` elevated card on subtle grid canvas; email, password, show/hide toggle, inline error banner, SSO placeholder button (P1).
2. **Organisation Onboarding (`/app/onboarding`)**: 2-step setup (Org Name + Slug + Industry + Data Retention Days -> Invite initial team members).
3. **Dashboard (`/app/dashboard`)**: 4 KPI cards (`Active Campaigns`, `Candidates Invited`, `Completion Rate`, `Avg Turnaround`), Recent Campaigns table, Recent Submissions feed with quick "View Report" CTA.
4. **Assessment Campaigns (`/app/campaigns`)**: Filterable table (`All`, `Draft`, `Scheduled`, `Active`, `Closed`), search bar, status pills, candidate funnel spark-bar (`Invited / Started / Completed`).
5. **Campaign Creation Wizard (`/app/campaigns/new`)**: Persistent multi-step layout; auto-saves draft campaign after Step 1 so page refresh never loses progress.
6. **JD Upload & Parsing**: Drag-and-drop dropzone (`PDF`, `DOCX`, `TXT`, max 5MB) + raw textarea tab; deterministic extraction skeleton loader with stage indicators (`Reading document` -> `Extracting competencies` -> `Mapping role level`).
7. **Skills Review & Selection**: Two-column layout: Must-Have vs Nice-to-Have skill chips, confidence badges, seniority selector, manual add combobox.
8. **Assessment Configuration**: Segmented selector (`Coding Only`, `Psychometric Only`, `Both`), difficulty picker, duration slider/input, allowed language checkboxes, proctoring toggles (Camera, Microphone, Screen Share, Tab-Switch Monitor) with clear candidate-impact explanations.
9. **Question Generation Review**: Split view per generated coding problem: Statement + Constraints + Starter Code tabs per language + Sample Test Cases + Hidden Test Cases (expandable for recruiter, clearly marked `Hidden from Candidate`). Actions: `Edit Inline`, `Regenerate Question`, `Add Test Case`.
10. **Candidate Import (`/app/campaigns/new#candidates`)**: Download `.xlsx/.csv` template link, drag-and-drop file uploader, preview table showing row validation status (`Valid` green, `Warning` amber, `Error` red with editable cells), plus "Add Single Candidate" drawer.
11. **Candidate Management (`/app/campaigns/:id/candidates`)**: Full roster table with status pills, invite sent timestamp, expiry override, resend invite button, invalidate/revoke token button.
12. **Scheduling**: Date-time range picker with timezone selector (defaults to browser TZ, stored as UTC), optional batch invite preview email.
13. **Assessment Monitoring (`/app/campaigns/:id/monitoring`)**: Live status table (`OTP_VERIFIED`, `IN_PROGRESS`, `SUBMITTED`), elapsed time, section progress, proctoring event count badge (`0 flags` / `2 tab switches` expandable drawer).
14. **Candidate Result Listing (`/app/campaigns/:id/reports`)**: Sortable results table strictly separating `Coding Score (%)` and `Psychometric Profile Summary (Top 2 Poles)` — no combined single number.
15. **Detailed Assessment Report (`/app/campaigns/:id/reports/:ccId`)**:
    - Header: Candidate metadata, completion timestamp, proctoring integrity summary, Export PDF/JSON button.
    - **Tab/Section 1 — Technical Coding Evaluation**: Overall score, per-problem breakdown, public & hidden test pass matrix, submitted source code viewer (read-only Monaco/Prism), complexity & quality notes.
    - **Tab/Section 2 — Workplace Behavioural Profile**: 8-axis Radar Chart + 8 Bipolar Spectrum Bars (`0–100`), qualitative workplace strengths/collaboration notes, explicit **Non-Diagnostic Disclaimer Banner**.
16. **Webhook Management (`/app/integrations/webhooks`)**: Endpoint list (`URL`, `Subscribed Events`, `Active Toggle`, `Last Delivery Status`), "Add Endpoint" modal, reveal-once Signing Secret (`whsec_...`), Delivery Log drawer with HTTP status, latency, request/response payload inspector, and "Replay Delivery" button.
17. **API Integration Settings (`/app/integrations/api-keys`)**: Create API Key modal (name, scopes checkboxes, expiry), one-time copy modal, active keys list (prefix + last 4 chars only, last used timestamp, revoke action).
18. **Organisation Settings (`/app/settings/organisation`)**: Org name, notification sender name, candidate data retention policy (`90 / 180 / 365 days`), default proctoring policy.
19. **User & Role Management (`/app/settings/team`)**: Invite member by email, assign `ORG_ADMIN`, `RECRUITER`, or `HIRING_MANAGER`, deactivate user, audit notice.

### 5.2 Candidate Application (12 Screens / States)
1. **Invitation Landing (`/assess/:token`)**: Org name, Campaign role title, Assessment composition badges (`Coding · 45m`, `Psychometric · 12m`), expiry countdown, "Verify Email to Begin" CTA. Clear expired/completed states if token is invalid.
2. **Email OTP Verification**: Masked email display (`j***@example.com`), "Send Verification Code" button, 6-digit OTP input boxes (auto-advance + paste support), 60s resend cooldown timer, max-attempt lockout state.
3. **Assessment Instructions**: Structured rules card: timer behavior (coding timer starts on Begin; psychometric untimed/soft-paced), allowed IDE features, autosave assurance, support contact.
4. **Privacy & Consent**: Explicit checkboxes for (a) assessment data processing & org sharing, (b) proctoring telemetry/camera/screen capture (shown dynamically based on `AssessmentConfiguration`), and (c) Psychometric non-diagnostic disclosure. "I Agree & Continue" disabled until required consents checked.
5. **Browser / Device Compatibility Check**: Validates supported desktop browser (Chrome/Edge/Firefox/Safari modern versions), viewport width (`>= 1024px` required for Coding; mobile allowed with warning for Psychometric-only), `localStorage` & WebSocket/API reachability.
6. **Screen-Sharing Permission** *(conditional on config)*: Explains why screen sharing is requested, triggers `navigator.mediaDevices.getDisplayMedia()`, verifies active video track (`track.readyState === 'live'`), handles mid-exam `onended` revocation gracefully with pause/warning modal.
7. **Camera & Microphone Check** *(conditional on config)*: Live preview mirror, 3-tier front-camera fallback, audio RMS meter bar (not blocking if mic optional), explicit permission denial troubleshooting instructions.
8. **Network Readiness Check**: Runs 3 lightweight 1-byte latency probes (`/api/v1/health/probe?size=1`), displays latency (`ms`) and connection status (`Optimal` / `Fair` / `Unstable`).
9. **Coding Examination Interface**: Full-height `100vh` workspace; left resizable pane (problem statement, constraints, sample cases), right top pane (Monaco Editor + language switcher + reset), right bottom pane (Run Sample output + Hidden count lock badge + Submit Code button). Multi-question switcher tabs if >1 problem.
10. **Psychometric Examination Interface**: Centered `680px` single-card layout, clear item number (`14 / 40`), 5-point Likert pills OR A/B forced-choice cards, keyboard navigation (`1-5`, `ArrowLeft/Right`), optimistic auto-save badge.
11. **Assessment Navigation**: Section overview modal/drawer showing status of all Coding problems (`Not Started`, `Draft Saved`, `Submitted`) and Psychometric completion (`40 / 40 Answered`), preventing accidental premature submission.
12. **Submission Confirmation**: Verified receipt screen with Confirmation ID, UTC/local timestamp, sections completed, and clear instruction that the window may now be closed.

### 5.3 Integrator Portal (`/integrator`) (4 Screens)
1. **Integrator Configuration**: Configure target API Base URL + `X-API-Key` (stored in sessionStorage for demo).
2. **Campaign & Candidate Trigger Console**: Form/JSON builder to call `POST /api/v1/integrations/campaigns` and `POST /api/v1/integrations/campaigns/:id/candidates`, showing generated candidate invite links immediately.
3. **Live Webhook Receiver & HMAC Verifier**: Built-in webhook listener endpoint (`/api/integrator/webhook-sink`) that verifies `X-SignalBench-Signature`, logs raw headers + payload + verification pass/fail badge in real time.
4. **Consumed Report Viewer**: Fetches `GET /api/v1/integrations/reports/:ccId` and renders the consumed JSON alongside a visual summary verifying data fidelity.

---

## 6. Responsive, Interaction, State & Accessibility Specifications

### 6.1 Responsive Breakpoints
- `xl` (`>= 1280px`): Full multi-pane Recruiter tables & Candidate split IDE.
- `md` (`768px–1279px`): Recruiter sidebar collapses to icon rail; Coding IDE stacks vertically or narrows problem pane to `35%`.
- `sm` (`< 768px`):
  - Recruiter dashboard cards stack `1-col`; tables switch to card rows.
  - **Candidate Coding Gate**: Displays a clear "Desktop Browser Required (`>= 1024px`)" notice before starting a Coding assessment so candidates never struggle on a phone keyboard. Psychometric-only assessments remain fully usable on mobile (`>= 360px`).

### 6.2 Interaction & Micro-Feedback Standards
- **Autosave Debounce**: Coding drafts autosave to `localStorage` immediately on keystroke and sync to backend every `5s` (or on blur/Run). Psychometric answers `PUT` immediately on selection with optimistic UI + retry queue.
- **Timers**: Coding countdown displayed persistently (`MM:SS`), turns amber `< 5m`, red `< 1m`, synced against server `deadline_at` every `30s` to prevent client clock drift.
- **Buttons**: Subtle `150ms ease` hover lift on marketing/primary CTAs (`translateY(-1px)`), disabled pointer + spinner during in-flight mutations to prevent double-submit.

### 6.3 Error, Loading & Empty States
- **Loading**: Skeleton loaders matching final card/table dimensions (never jarring layout jumps); AI extraction displays step-by-step progress labels.
- **Empty States**: Clear icon + 1-sentence explanation + single primary CTA (e.g., *"No candidates imported yet — Upload an Excel sheet or add a candidate manually"*).
- **Error States**: Actionable human-readable banner with `correlation_id` for support; network drops during candidate exam show a non-blocking `"Reconnecting… your code is safely saved locally"` pill rather than wiping the screen.

### 6.4 Accessibility (WCAG 2.1 AA)
- Minimum contrast `4.5:1` for normal text, `3:1` for large text and UI borders.
- All interactive controls reachable via `Tab` / `Shift+Tab` with visible `2px #6D5DFC` focus rings.
- Psychometric Likert scales implemented with `role="radiogroup"` and `aria-checked`, supporting arrow-key & numeric (`1–5`) selection.
- Test run completion and timer warnings announced via `aria-live="polite"` / `aria-live="assertive"` regions.
- Respects `prefers-reduced-motion: reduce` by disabling animations/transitions.
