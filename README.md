# WelHire Test Suites — Candidate Examination Platform

> Product brand: **WelHire Test Suites**. Some internal package names, protocol headers, and compatibility identifiers still use the legacy `signalbench` namespace and must not be changed without a coordinated API/package migration.

Complete candidate-facing assessment application (`apps/candidate`), candidate runtime & code execution backend (`apps/api`), shared contracts (`packages/contracts`), original WBPI-40 psychometric engine (`packages/psychometric-engine`), and WelHire Test Suites design system primitives (`packages/ui`).

## Architecture & Packages

- `packages/contracts`: Strict Zod `.strict()` DTOs, OpenAPI-aligned TypeScript contracts, canonical error codes, and webhook payload types.
- `packages/psychometric-engine`: Original 40-item **Workplace Behavioural Preferences Inventory (WBPI-40)** across 8 dimensions (`DOM`, `EXT`, `PAT`, `FRM`, `DEC`, `ADP`, `LED`, `COL`), reverse-scored consistency checks, latency anomaly detection, and non-diagnostic disclaimers (`WBPI-v1`).
- `packages/ui`: WelHire Test Suites visual tokens (`#1E296B`, `#6D5DFC`, `#10B981`, `#0B1020`), typography, SVG logo lockups, and accessible primitives.
- `apps/api`: Fastify modular monolith (`:4000`) with Mongoose `tenantIsolationPlugin`, CSPRNG email OTP + rate limiting/lockout, `CandidateSession` JWT (`aud: 'candidate'`), isolated code execution (`DockerSandboxRunner` + `SubprocessSandboxRunner`), proctoring telemetry ingestion, idempotent submission, decoupled report generation, and HMAC-SHA256 webhook outbox.
- `apps/candidate`: Next.js 15 distraction-free examination portal (`:3002`) with invite validation, 6-digit OTP verification, dynamic consent disclosures, browser/screen/camera/mic/1-byte network readiness checks, Monaco split-pane Coding IDE, WBPI-40 inventory UI, autosave + offline retry queues, and completion receipt.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run the backend API (`http://localhost:4000`, auto-seeds demo invites in development):
   ```bash
   npm run dev:api
   ```
3. Run the candidate frontend (`http://localhost:3002`):
   ```bash
   npm run dev:candidate
   ```

### Microsoft Foundry JD extraction

After signing in with the shared hackathon tenant, enable Foundry-backed skill extraction:

```bash
az login --tenant Welspungroup.onmicrosoft.com
$env:FOUNDRY_ENABLED = "true"
$env:FOUNDRY_MODEL = "gpt-5.4-mini"
npm run dev:api
```

The API obtains an Entra ID token through Azure CLI and calls the shared AI Gateway. No API key is used. If Foundry is disabled or unavailable, the existing Gemini/local deterministic fallback remains active.
4. Open `http://localhost:3002` in your browser to launch any seeded demo invitation (`Combined`, `Coding Only`, `Psychometric Only`, `Expired`, `Submitted`).

## Automated Tests

```bash
npm run typecheck
npm test
```
