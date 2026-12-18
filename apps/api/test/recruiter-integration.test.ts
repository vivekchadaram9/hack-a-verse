import crypto from 'node:crypto';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, SignalBenchApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/db/connection';
import { parseAndValidateCandidateSheet } from '../src/modules/candidates/candidateImportService';
import { parseUploadedJdBuffer } from '../src/modules/campaigns/jdParser';
import { hmacSha256Hex } from '../src/shared/crypto';

describe('SignalBench Recruiter, AI Assessment & Integration E2E Suite', () => {
  let sbApp: SignalBenchApp;
  let orgAToken = '';
  let orgBToken = '';
  let orgACampaignId = '';
  let apiKeyRaw = '';
  let webhookSecret = '';
  const receivedWebhooks: Array<{
    headers: http.IncomingHttpHeaders;
    rawBody: string;
    parsed: any;
  }> = [];
  let webhookServer: http.Server;
  let webhookUrl = '';

  beforeAll(async () => {
    await connectDatabase();

    webhookServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        receivedWebhooks.push({
          headers: req.headers,
          rawBody,
          parsed: JSON.parse(rawBody),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise<void>((resolve) => {
      webhookServer.listen(0, '127.0.0.1', () => {
        const addr = webhookServer.address() as { port: number };
        webhookUrl = `http://127.0.0.1:${addr.port}/webhook`;
        resolve();
      });
    });

    sbApp = await buildApp({
      config: {
        port: 0,
        host: '127.0.0.1',
        nodeEnv: 'test',
        jwtSecret: 'test-jwt-secret-at-least-32-characters-long',
        otpHmacSecret: 'test-otp-hmac-secret-at-least-32-chars',
        sandboxMode: 'subprocess',
        corsOrigins: ['http://localhost:3001'],
        enableDevDemoRoutes: true,
        smtpPort: 1025,
        smtpFrom: 'test@signalbench.local',
        allowLocalWebhooks: true,
      },
    });
  }, 60000);

  afterAll(async () => {
    await sbApp?.app.close();
    await disconnectDatabase();
    if (webhookServer) {
      webhookServer.closeAllConnections?.();
      await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    }
  });

  it('rejects unsupported JD file types and invalid PDF headers', async () => {
    await expect(
      parseUploadedJdBuffer(Buffer.from('MZfake-exe'), 'malware.exe', 'application/octet-stream')
    ).rejects.toThrow(/Unsupported JD file type/);

    await expect(
      parseUploadedJdBuffer(Buffer.from('NOT-A-PDF-HEADER-CONTENT-LONG-ENOUGH'), 'fake.pdf', 'application/pdf')
    ).rejects.toThrow(/Invalid PDF file header/);
  });

  it('validates candidate CSV import with error report and duplicate detection', () => {
    const csv = [
      'Candidate Number,Candidate Name,Email Address,Years of Experience',
      'CAND001,John Doe,john@example.com,4',
      'CAND002,Jane Doe,not-an-email,6',
      ',Missing Number,miss@example.com,3',
      'CAND004,Dup John,john@example.com,2',
    ].join('\n');

    const preview = parseAndValidateCandidateSheet(Buffer.from(csv, 'utf8'), 'candidates.csv');
    expect(preview.total_rows).toBe(4);
    expect(preview.valid_rows).toHaveLength(1);
    expect(preview.invalid_rows).toHaveLength(3);
    expect(preview.duplicate_emails_in_file).toContain('john@example.com');
    expect(preview.error_report_csv).toContain('Invalid or missing Email Address');
    expect(preview.error_report_csv).toContain('Missing Candidate Number');
  });

  it('registers two organisations and enforces strict multi-tenant isolation & RBAC', async () => {
    const regA = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-org',
      payload: {
        organisation_name: 'Tenant Alpha Corp',
        full_name: 'Alice Admin',
        email: 'alice@alpha.example.com',
        password: 'StrongPassword123!',
      },
    });
    expect(regA.statusCode).toBe(201);
    orgAToken = regA.json().data.access_token;

    const regB = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-org',
      payload: {
        organisation_name: 'Tenant Beta Corp',
        full_name: 'Bob Admin',
        email: 'bob@beta.example.com',
        password: 'StrongPassword123!',
      },
    });
    expect(regB.statusCode).toBe(201);
    orgBToken = regB.json().data.access_token;

    // Org A creates a campaign
    const campRes = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        title: 'Senior Node.js Platform Role',
        job_title: 'Senior Node.js Engineer',
        target_seniority: 'SENIOR',
        assessment_type: 'COMBINED',
        duration_minutes: 45,
      },
    });
    expect(campRes.statusCode).toBe(201);
    orgACampaignId = campRes.json().data._id;

    // Org B cannot access Org A's campaign
    const crossRead = await sbApp.app.inject({
      method: 'GET',
      url: `/api/v1/campaigns/${orgACampaignId}`,
      headers: { authorization: `Bearer ${orgBToken}` },
    });
    expect(crossRead.statusCode).toBe(404);

    // Add Hiring Manager in Org A and verify RBAC blocks API key creation
    const addHm = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/org/users',
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        full_name: 'Harry HiringManager',
        email: 'harry@alpha.example.com',
        role: 'HIRING_MANAGER',
        password: 'StrongPassword123!',
      },
    });
    expect(addHm.statusCode).toBe(201);

    const hmLogin = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'harry@alpha.example.com', password: 'StrongPassword123!' },
    });
    const hmToken = hmLogin.json().data.access_token;

    const hmKeyTry = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/api-keys',
      headers: { authorization: `Bearer ${hmToken}` },
      payload: { name: 'Forbidden Key', scopes: ['campaigns:read'] },
    });
    expect(hmKeyTry.statusCode).toBe(403);
  });

  it('extracts JD skills, generates sandbox-validated equivalent variants, locks, schedules & delivers HMAC webhooks', async () => {
    // 1. Register webhook endpoint in Org A
    const whRes = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/webhooks',
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        url: webhookUrl,
        description: 'Test Sink',
        subscribed_events: [
          'skills.extracted',
          'assessment.generated',
          'assessment.scheduled',
          'assessment.invitation.sent',
          'campaign.created',
        ],
      },
    });
    expect(whRes.statusCode).toBe(201);
    webhookSecret = whRes.json().data.signing_secret;

    // 2. Submit JD synchronously/async & verify extraction
    const jdRes = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${orgACampaignId}/jd`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        raw_text:
          'We need a Senior TypeScript, Node.js, and MongoDB engineer with 5+ years of experience in Data Structures and Algorithms.',
        source_type: 'MANUAL',
        async: false,
      },
    });
    expect(jdRes.statusCode).toBe(200);
    const extractedSkills = jdRes.json().data.job_description.skills;
    expect(extractedSkills.length).toBeGreaterThanOrEqual(3);

    // 3. Configure & Generate equivalent-difficulty variants + verify sandbox validation
    const genRes = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${orgACampaignId}/questions/generate`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        question_count: 2,
        variant_count_per_slot: 2,
        difficulty: 'MEDIUM',
        allowed_languages: ['typescript'],
        async: false,
      },
    });
    expect(genRes.statusCode).toBe(200);
    const questions = genRes.json().data.questions;
    expect(questions).toHaveLength(4); // 2 slots * 2 variants
    expect(questions.every((q: any) => q.reference_validated === true)).toBe(true);

    // 4. Lock assessment
    const lockRes = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${orgACampaignId}/assessment/lock`,
      headers: { authorization: `Bearer ${orgAToken}` },
    });
    expect(lockRes.statusCode).toBe(200);
    expect(lockRes.json().data.is_locked).toBe(true);

    // 5. Enroll two candidates & verify distinct equivalent variants assigned
    const enrollRes = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${orgACampaignId}/candidates/confirm`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        default_assessment_type: 'COMBINED',
        candidates: [
          { candidate_number: 'CAND101', full_name: 'Maya One', email: 'maya1@example.com', years_of_experience: 5 },
          { candidate_number: 'CAND102', full_name: 'Leo Two', email: 'leo2@example.com', years_of_experience: 4 },
        ],
      },
    });
    expect(enrollRes.statusCode).toBe(201);

    const rosterRes = await sbApp.app.inject({
      method: 'GET',
      url: `/api/v1/campaigns/${orgACampaignId}/candidates`,
      headers: { authorization: `Bearer ${orgAToken}` },
    });
    const roster = rosterRes.json().data.candidates;
    expect(roster).toHaveLength(2);
    expect(roster[0].assigned_question_ids).not.toEqual(roster[1].assigned_question_ids);

    // 6. Schedule & dispatch invitations
    const schedRes = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${orgACampaignId}/schedule`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
        timezone: 'UTC',
        suppress_email: true,
      },
    });
    expect(schedRes.statusCode).toBe(200);
    expect(schedRes.json().data.invitations).toHaveLength(2);

    // Wait briefly for async webhook fan-out & verify HMAC signature
    await new Promise((r) => setTimeout(r, 400));
    expect(receivedWebhooks.length).toBeGreaterThanOrEqual(2);
    const sampleWh = receivedWebhooks[receivedWebhooks.length - 1];
    const sigHeader = String(sampleWh.headers['x-signalbench-signature']);
    const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
    const expectedHmac = hmacSha256Hex(webhookSecret, `${parts.t}.${sampleWh.rawBody}`);
    expect(parts.v1).toBe(expectedHmac);
  }, 30000);

  it('supports WelHire-style X-API-Key integrations with Idempotency-Key protection', async () => {
    const keyRes = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/api-keys',
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        name: 'WelHire Connector',
        scopes: ['campaigns:read', 'campaigns:write', 'candidates:write', 'reports:read'],
      },
    });
    expect(keyRes.statusCode).toBe(201);
    apiKeyRaw = keyRes.json().data.raw_key;

    const idemKey = `welhire-${crypto.randomUUID()}`;
    const create1 = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/campaigns',
      headers: { 'x-api-key': apiKeyRaw, 'idempotency-key': idemKey },
      payload: {
        title: 'WelHire Synced Backend Role',
        external_campaign_id: 'WH-JOB-8821',
        assessment_type: 'CODING',
        duration_minutes: 45,
      },
    });
    expect(create1.statusCode).toBe(201);
    const campId = create1.json().data._id;

    // Replay same Idempotency-Key + same body -> returns exact same campaign ID
    const createReplay = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/campaigns',
      headers: { 'x-api-key': apiKeyRaw, 'idempotency-key': idemKey },
      payload: {
        title: 'WelHire Synced Backend Role',
        external_campaign_id: 'WH-JOB-8821',
        assessment_type: 'CODING',
        duration_minutes: 45,
      },
    });
    expect(createReplay.statusCode).toBe(201);
    expect(createReplay.json().data._id).toBe(campId);

    // Replay same Idempotency-Key + different body -> 409 conflict
    const createMismatch = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/integrations/campaigns',
      headers: { 'x-api-key': apiKeyRaw, 'idempotency-key': idemKey },
      payload: {
        title: 'Different Title',
        assessment_type: 'CODING',
        duration_minutes: 45,
      },
    });
    expect(createMismatch.statusCode).toBe(409);

    // Enroll external candidate with external_candidate_id
    const enrollExt = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/integrations/campaigns/${campId}/candidates`,
      headers: { 'x-api-key': apiKeyRaw },
      payload: {
        suppress_email: true,
        candidates: [
          {
            full_name: 'WelHire Candidate',
            email: 'wh.cand@example.com',
            external_candidate_id: 'WH-CAND-550',
            years_of_experience: 4,
          },
        ],
      },
    });
    expect(enrollExt.statusCode).toBe(201);
    expect(enrollExt.json().data.enrolled[0].external_candidate_id).toBe('WH-CAND-550');

    const statusRes = await sbApp.app.inject({
      method: 'GET',
      url: `/api/v1/integrations/campaigns/${campId}/status`,
      headers: { 'x-api-key': apiKeyRaw },
    });
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().data.external_campaign_id).toBe('WH-JOB-8821');
    expect(statusRes.json().data.total_candidates).toBe(1);
  });

  it('auto-generates and assigns coding questions if COMBINED campaign is scheduled directly without Step 3 generate click', async () => {
    const createCamp = await sbApp.app.inject({
      method: 'POST',
      url: '/api/v1/campaigns',
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        title: 'Direct Schedule Combined Campaign',
        job_title: 'AI Engineer',
        target_seniority: 'MID',
        assessment_type: 'COMBINED',
        duration_minutes: 45,
      },
    });
    expect(createCamp.statusCode).toBe(201);
    const campId = createCamp.json().data._id;

    const addCand = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${campId}/candidates/confirm`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        default_assessment_type: 'COMBINED',
        candidates: [
          {
            candidate_number: 'CAND900',
            full_name: 'Direct Schedule Tester',
            email: 'direct.tester@example.com',
            years_of_experience: 2,
            assigned_assessment_type: 'COMBINED',
          },
        ],
      },
    });
    expect(addCand.statusCode).toBe(201);

    const sched = await sbApp.app.inject({
      method: 'POST',
      url: `/api/v1/campaigns/${campId}/schedule`,
      headers: { authorization: `Bearer ${orgAToken}` },
      payload: {
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
        timezone: 'Asia/Kolkata',
        suppress_email: true,
      },
    });
    expect(sched.statusCode).toBe(200);

    const roster = await sbApp.app.inject({
      method: 'GET',
      url: `/api/v1/campaigns/${campId}/candidates`,
      headers: { authorization: `Bearer ${orgAToken}` },
    });
    expect(roster.statusCode).toBe(200);
    const candRow = roster.json().data.candidates[0];
    expect(candRow.assigned_question_ids).toHaveLength(2);
    expect(candRow.invite_url).toMatch(/^\/assess\//);

    const rawToken = candRow.invite_url.replace('/assess/', '');
    const invSummary = await sbApp.app.inject({
      method: 'GET',
      url: `/api/v1/candidate/invitations/${rawToken}`,
    });
    expect(invSummary.statusCode).toBe(200);
    expect(invSummary.json().data.coding_question_count).toBeGreaterThanOrEqual(2);
  }, 30000);
});
