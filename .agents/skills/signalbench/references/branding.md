# WelHire Test Labs — Core Brand & Design Guidelines

> **Canonical Visual Identity Manual** for **WelHire Test Labs** (Hack-a-verse Assessment Platform).  
> Adhere strictly to these color tokens, typography rules, logo treatments, surface modes, and interaction principles across the Recruiter Portal (`/app`), Candidate Examination App (`/assess`), Reference Integrator Portal (`/integrator`), emails, and offline/error screens.

---

## 1. Brand Identity & Product Voice

- **Platform Name**: **WelHire Test Labs**
- **Brand Personality**: Authoritative, transparent, calm under pressure, enterprise-grade.
- **Visual Metaphor**: Precision telemetry & calibrated clarity — crisp hairline grids, tabular numeric alignment, and deliberate contrast between high-density recruiter analytics and distraction-free candidate focus.
- **Strict IP Rule**: Never copy branding, logos, color combinations, question wording, or terminology from Equip, TestGorilla, Mercer Mettl, HackerRank, CodeSignal, or Predictive Index.

---

## 2. Color Palette

### Primary Brand & Accent Colors
- **Primary Deep Indigo**: `#1E296B` (HSL: `231°, 56%, 27%`) — Primary brand authority, headers, active navigation indicators, primary action buttons.
- **Primary Hover Indigo**: `#161F54` (HSL: `231°, 58%, 21%`) — Primary interactive hover/active state.
- **Accent Electric Violet**: `#6D5DFC` (HSL: `246°, 96%, 68%`) — AI skill extraction highlights, active wizard steps, keyboard focus rings, interactive glow accents.
- **Accent Signal Emerald**: `#10B981` (HSL: `160°, 84%, 39%`) — Verified readiness checks, passing test cases, healthy webhook deliveries.

### Neutrals & Surfaces
- **App Canvas (Light)**: `#F8FAFC` (HSL: `210°, 40%, 98%`) — Recruiter & Integrator page background.
- **Elevated Surface**: `#FFFFFF` (HSL: `0°, 0%, 100%`) — Cards, tables, modals, Candidate Psychometric & Onboarding cards.
- **Subtle Surface**: `#F1F5F9` (HSL: `210°, 40%, 96%`) — Table headers, secondary panels, inline tags.
- **Adaptive Dark Surface (IDE & Hero)**: `#0B1020` (HSL: `226°, 49%, 8%`) — Coding IDE dark mode, atmospheric auth/status banners, JSON payload inspectors.
- **Main Text (Primary)**: `#0F172A` (HSL: `222°, 47%, 11%`) — Body copy and headings on light surfaces (> 15:1 contrast).
- **Secondary Text**: `#475569` (HSL: `215°, 19%, 35%`) — Labels, subheaders, helper descriptions.
- **Muted Text**: `#64748B` (HSL: `215°, 16%, 47%`) — Timestamps, placeholders, metadata (>= 4.6:1 contrast on `#FFFFFF`).
- **Default Hairline Border**: `#E2E8F0` (HSL: `214°, 32%, 91%`).

### Semantic Status Colors
- **Success**: `#059669` (`#ECFDF5` tinted surface) — Passed, Completed, Delivered.
- **Warning**: `#D97706` (`#FFFBEB` tinted surface) — Expiring invite, Partial pass, Proctoring notice.
- **Danger**: `#DC2626` (`#FEF2F2` tinted surface) — Failed test, Dead-letter webhook, Timer `< 60s`.
- **Info**: `#2563EB` (`#EFF6FF` tinted surface) — In progress, Scheduled, Queued.

---

## 3. Typography

- **Display & Headings**: `Plus Jakarta Sans`, `Inter`, sans-serif (weights `600`, `700`, tight tracking `-0.02em` on display sizes).
- **Body & UI Controls**: `Inter`, system-ui, `-apple-system`, sans-serif (base `14px` / `20px` line-height).
- **Code, Tokens, Timers & Payloads**: `JetBrains Mono`, `Fira Code`, monospace (`13px` / `20px` line-height).
- **Numeric Discipline**: Always apply `font-variant-numeric: tabular-nums` to countdown timers, test-case pass counts (`7/8`), percentages, latencies (`42ms`), and psychometric dimension scores (`72`).

---

## 4. Visual Assets & Logo Usage Rules

1. **Logo Lockup**: Geometric 3-bar ascending signal glyph in Electric Violet (`#6D5DFC`) + Emerald (`#10B981`) paired with `WelHire Test Labs` wordmark in Deep Indigo (`#1E296B`) on light backgrounds.
2. **Dark Background Wrapping**: When placing the standard dark-text logo over dark atmospheric surfaces (`#0B1020` or `#1E296B`), either switch to the monochrome white wordmark variant OR wrap the lockup in a translucent high-contrast light glass pill (`background: rgba(255, 255, 255, 0.94); backdrop-filter: blur(8px); padding: 6px 12px; border-radius: 10px;`).
3. **Favicon & Email Header**: Use the standalone `32x32` signal glyph inside a `#1E296B` rounded square (`rx=8`).

---

## 5. Dual-Surface UI Principles

### A. Recruiter & Integrator Surfaces (`/app`, `/integrator`)
- **Enterprise Restraint**: Avoid heavy neon gradients on working tables. Reserve subtle violet-indigo glass accents (`rgba(109, 93, 252, 0.08)`) for AI extraction banners, active wizard indicators, and primary hero headers.
- **Technical vs Behavioural Separation**: In every report view and comparison table, render **Coding Evaluation** (indigo/emerald palette) and **Workplace Behavioural Profile** (violet/slate neutral palette) in visually distinct cards. Never combine them into a single blended score badge.

### B. Candidate Examination Surface (`/assess`)
- **Distraction-Free Trust**: No marketing footers, no external links, no animated background clutter during the active exam.
- **Onboarding & Psychometric**: Crisp `#FFFFFF` elevated `680px` centered card on `#F8FAFC` canvas.
- **Coding IDE**: Full-viewport `100vh` split layout (`40%` problem / `60%` Monaco + console), defaulting to dark IDE theme (`#0B1020`) with a high-contrast light-mode toggle available in the editor toolbar.

---

## 6. Development Principles for Code Creation

1. **Always Embed Responsive Designs**: Verify layouts across `>= 1280px`, `768px–1279px`, and `<= 600px`. Candidate Coding IDE must display a clear desktop-required gate below `1024px`, while Candidate Psychometric and Recruiter views must adapt cleanly down to `360px`.
2. **Calibrated Glassmorphism & Elevation**: Use `1px solid var(--sb-border-default)` + subtle layered shadows (`0 1px 3px rgba(15, 23, 42, 0.08)`). Apply translucent glass blur (`backdrop-filter: blur(12px)`) on sticky exam headers, floating autosave pills, and modal overlays.
3. **Calibrated Interactions**: Primary and accent buttons use smooth `150ms cubic-bezier(0.2, 0, 0, 1)` transitions with subtle hover lift (`transform: translateY(-1px)`) and clear focus rings (`0 0 0 3px rgba(109, 93, 252, 0.25)`). Respect `prefers-reduced-motion: reduce`.
4. **Thoughtful State Coverage**: Every async screen must ship with dimension-matched skeleton loaders, actionable error banners displaying `request_id`, and empty states with a single clear next CTA.
5. **Accessible Contrast (WCAG 2.1 AA)**: Never place `#64748B` or lighter muted text on tinted backgrounds where contrast drops below `4.5:1`.
