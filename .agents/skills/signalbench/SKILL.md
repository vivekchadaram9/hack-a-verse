---
name: signalbench
description: >-
  Canonical product architecture, branding guidelines, multi-tenant contracts, and
  implementation decisions for WelHire Test Labs (Hack-a-verse Coding & Psychometric Assessment Platform).
  Use this skill whenever designing, implementing, debugging, or integrating the Recruiter Portal,
  Candidate Examination App, Integrator Sandbox App, Backend API, Sandbox Runner, or Webhooks.
---

# WelHire Test Labs Knowledge Base & Engineering Skill

> **Platform**: WelHire Test Labs (Hack-a-verse Online Assessment Platform)  
> **Scope (v1)**: Strictly two assessment categories — **Coding Assessments** and **Workplace Psychometric Assessments (WBPI-40)**.  
> **Architecture**: Modular Monolith (`Fastify + MongoDB Atlas (Mongoose) + Redis/BullMQ`) + Isolated Code Sandbox (`Judge0 / Docker`) + 3 Next.js Frontends.

This skill serves as the canonical engineering handbook and contract registry for all agents building or extending WelHire Test Labs. Do **not** invent conflicting routes, schemas, branding tokens, or security shortcuts—follow the references below.

---

## 1. Mandatory Reference Manuals (Read Before Coding)

1. **Brand & UI System (Required for all UI work)**:  
   Read [branding.md](./references/branding.md) for color palette (`#1E296B`, `#6D5DFC`, `#10B981`, `#0B1020`), typography (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`), logo wrapping rules, dual-surface contrast, and responsive/accessibility rules.
2. **Candidate & Integrator Implementation Decisions (Required for `apps/candidate` & `apps/integrator`)**:  
   Read [candidate-integrator-decisions.md](./references/candidate-integrator-decisions.md) for OTP lifecycle, hardware/screen/network readiness probes, server-authoritative timers, hidden test-case isolation, HMAC-SHA256 webhook verification, idempotency, and decoupled report rendering.

### Full Architecture Specification Suite (`docs/`)
- **PRD, Roles, Journeys & Sitemap**: [01-prd-and-journeys.md](../../../docs/01-prd-and-journeys.md)
- **Design System, Wireframes & Screen Specs**: [02-design-system-and-ui.md](../../../docs/02-design-system-and-ui.md)
- **HLD & 10 Mermaid Architecture Diagrams**: [03-hld-and-diagrams.md](../../../docs/03-hld-and-diagrams.md)
- **LLD, 26 Entities, ER Diagram & Standards**: [04-lld-and-schema.md](../../../docs/04-lld-and-schema.md)
- **MongoDB Atlas `$jsonSchema`, Indexes & Atlas Search**: [mongo-schema.js](../../../docs/mongo-schema.js)
- **API Contracts & STRIDE Threat Model**: [05-api-contracts-and-security.md](../../../docs/05-api-contracts-and-security.md)
- **OpenAPI 3.1 Contract**: [openapi.yaml](../../../docs/openapi.yaml)
- **Hackathon P0/P1/P2 & Agent Ownership Contracts**: [06-hackathon-delivery-and-agent-contracts.md](../../../docs/06-hackathon-delivery-and-agent-contracts.md)

---

## 2. Infrastructure Routing & Application Map

| Route / Port | Application | Purpose / Stack |
|---|---|---|
| `/app` (`:3001`) | `apps/recruiter` | Recruiter, Org Admin & Hiring Manager workspace (Next.js 15 + Tailwind) |
| `/assess` (`:3002`) | `apps/candidate` | Distraction-free Candidate exam app (Next.js 15 + Monaco + Readiness checks) |
| `/integrator` (`:3003`) | `apps/integrator` | Reference ATS Integrator & live HMAC Webhook Receiver (Next.js 15) |
| `/api/v1` (`:4000`) | `apps/api` | Fastify Modular Monolith + BullMQ Workers (`MongoDB Atlas` + `Redis 7`) |
| Internal (`:2358`) | `sandbox` | Judge0 CE / Isolated Docker code runner (`--network=none`, CPU/Mem capped) |

---

## 3. Non-Negotiable Platform Invariants

1. **Strict Multi-Tenant Isolation**:
   - Every tenant-owned collection document includes `organisation_id` (UUID string, indexed & immutable).
   - Derive `organisation_id` exclusively from verified JWT or API Key claims—never from request payloads.
   - Enforce Mongoose `tenantIsolationPlugin` (via `AsyncLocalStorage` `TenantContext`) on all queries, updates, and aggregations, plus strict Zod `.strict()` + NoSQL `$`-operator sanitization.
2. **Hidden Test Case & Server-Truth Security**:
   - Never serialize `TestCase` rows where `is_hidden = true` to any `/api/v1/candidate/*` response.
   - Never accept client-submitted scores, durations, or verdicts; `coding_deadline_at` and code execution happen strictly server-side.
3. **Coding vs. Psychometric Separation**:
   - **WBPI-40** evaluates 8 original workplace behavioural dimensions (`DOM`, `EXT`, `PAT`, `FRM`, `DEC`, `ADP`, `LED`, `COL`) on `0–100`.
   - Behavioural preferences are **not** clinical diagnoses and must **never** be averaged into technical Coding scores.
4. **Original IP Only**:
   - Zero copied questions, scoring formulas, norms, or branding from Predictive Index, HackerRank, CodeSignal, TestGorilla, Mercer Mettl, or Equip.
5. **Webhook & Integration Safety**:
   - Outbox-backed `webhook_events` signed via `HMAC-SHA256(secret, "${timestamp}.${rawBody}")`.
   - Support `Idempotency-Key` on campaign creation, candidate enrollment, scheduling, and final exam submission.

---

## 4. Pre-Flight Verification Checklist (Before Marking Any Task Done)

- [ ] Does UI match tokens and contrast rules in [branding.md](./references/branding.md)?
- [ ] Are Coding and Psychometric metrics rendered separately with the non-diagnostic disclaimer?
- [ ] Are all Candidate & Integrator contracts in [candidate-integrator-decisions.md](./references/candidate-integrator-decisions.md) and [openapi.yaml](../../../docs/openapi.yaml) satisfied?
- [ ] Are hidden test cases (`is_hidden = true`) excluded from all candidate API responses?
- [ ] Are Zod validation, `organisation_id` tenant scoping, and unit/integration checks passing?
