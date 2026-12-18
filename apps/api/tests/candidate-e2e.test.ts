import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp, SignalBenchApp } from '../src/app';
import { loadConfig } from '../src/config/env';
import { connectDatabase, disconnectDatabase } from '../src/db/connection';
import {
  AssessmentCampaignModel,
  AssessmentReportModel,
  AssessmentSessionModel,
  CampaignCandidateModel,
  OrganisationModel,
} from '../src/db/models';
import { seedDemoAssessmentData, SeededDemoData } from '../src/db/seed';
import { TenantContext } from '../src/db/tenantContext';
import { SubprocessSandboxRunner } from '../src/modules/execution/sandboxRunner';
import { MemoryKVStore } from '../src/shared/kvStore';
import { sha256Hex } from '../src/shared/crypto';

describe('SignalBench Candidate Runtime & Security E2E Suite', () => {
  let ctx: SignalBenchApp;
  let kv: MemoryKVStore;
  let seeded: SeededDemoData;

  beforeAll(async () => {
    await connectDatabase();
    seeded = await seedDemoAssessmentData();
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.app.close();
    }
    await disconnectDatabase();
  });

  beforeEach(async () => {
    if (ctx) {
      await ctx.app.close();
    }
    kv = new MemoryKVStore();
    const baseConfig = loadConfig();
    ctx = await buildApp({
      config: {
        ...baseConfig,
        nodeEnv: 'test',
        enableDevDemoRoutes: true,
        sandboxMode: 'subprocess',
      },
      kv,
      codeRunner: new SubprocessSandboxRunner(),
    });
    ctx.notifications.clearDevOutbox();
  });

  async function authenticateToken(inviteToken: string, email?: string) {
    const reqRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/candidate/otp/request',
      payload: {
        invite_token: inviteToken,
        ...(email ? { confirmed_email: email } : {}),
      },
    });
    expect(reqRes.statusCode).toBe(202);

    const outbox = ctx.notifications.getDevOutbox();
    const otp = outbox[0]?.otp_preview;
    expect(otp).toMatch(/^[0-9]{6}$/);

    const verifyRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/candidate/otp/verify',
      payload: {
        invite_token: inviteToken,
        otp_code: otp,
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    return verifyRes.json().data as { access_token: string; session_id: string };
  }

  describe('1. Invitation & OTP Authentication', () => {
    it('rejects invalid, expired, and already submitted invitations with canonical codes', async () => {
      const missing = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/candidate/invitations/non-existent-token-123456',
      });
      expect(missing.statusCode).toBe(404);
      expect(missing.json().error.code).toBe('NOT_FOUND');

      const expired = await ctx.app.inject({
        method: 'GET',
        url: `/api/v1/candidate/invitations/${seeded.invites.expiredToken}`,
      });
      expect(expired.statusCode).toBe(410);
      expect(expired.json().error.code).toBe('INVITE_EXPIRED');

      const submitted = await ctx.app.inject({
        method: 'GET',
        url: `/api/v1/candidate/invitations/${seeded.invites.submittedToken}`,
      });
      expect(submitted.statusCode).toBe(409);
      expect(submitted.json().error.code).toBe('INVITE_ALREADY_SUBMITTED');
    });

    it('returns masked email without exposing internal database secrets', async () => {
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/v1/candidate/invitations/${seeded.invites.combinedToken}`,
      });
      expect(res.statusCode).toBe(200);
      const data = res.json().data;
      expect(data.masked_email).toBe('jo***@example.com');
      expect(data.organisation_name).toBe('Acme Cloud Engineering');
      expect(data.coding_question_count).toBe(2);
      expect(data.psychometric_item_count).toBe(40);
    });

    it('rejects mismatched email confirmation and enforces OTP resend cooldown & lockout', async () => {
      const badEmail = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/request',
        payload: {
          invite_token: seeded.invites.codingOnlyToken,
          confirmed_email: 'wrong@example.com',
        },
      });
      expect(badEmail.statusCode).toBe(403);
      expect(badEmail.json().error.code).toBe('EMAIL_MISMATCH');

      // Clear cooldown key to test valid request -> cooldown -> lockout
      const tokenHash = sha256Hex(seeded.invites.codingOnlyToken);
      await kv.del(`sb:otp:cooldown:${tokenHash}`);
      await kv.del(`sb:otp:req:${tokenHash}`);

      const okReq = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/request',
        payload: {
          invite_token: seeded.invites.codingOnlyToken,
          confirmed_email: seeded.candidateEmails.codingOnly,
        },
      });
      expect(okReq.statusCode).toBe(202);

      // Immediate second request triggers 60s cooldown rate limit
      const rapidResend = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/request',
        payload: {
          invite_token: seeded.invites.codingOnlyToken,
        },
      });
      expect(rapidResend.statusCode).toBe(429);
      expect(rapidResend.json().error.code).toBe('RATE_LIMITED');

      // 5 wrong OTP attempts trigger OTP_LOCKED
      for (let i = 0; i < 4; i += 1) {
        const badVerify = await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/candidate/otp/verify',
          payload: {
            invite_token: seeded.invites.codingOnlyToken,
            otp_code: '000000',
          },
        });
        expect(badVerify.statusCode).toBe(401);
        expect(badVerify.json().error.code).toBe('OTP_INVALID');
      }

      const fifthAttempt = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/verify',
        payload: {
          invite_token: seeded.invites.codingOnlyToken,
          otp_code: '000000',
        },
      });
      expect(fifthAttempt.statusCode).toBe(429);
      expect(fifthAttempt.json().error.code).toBe('OTP_LOCKED');
    });

    it('detects expired OTP and prevents session fixation by rotating JTI', async () => {
      const tokenHash = sha256Hex(seeded.invites.psychometricOnlyToken);
      await kv.del(`sb:otp:cooldown:${tokenHash}`);
      await kv.del(`sb:otp:req:${tokenHash}`);
      await kv.del(`sb:otp:lock:${tokenHash}`);

      const firstAuth = await authenticateToken(
        seeded.invites.psychometricOnlyToken,
        seeded.candidateEmails.psychometricOnly
      );

      // Re-verify with a new OTP rotates active_jti and invalidates first JWT
      await kv.del(`sb:otp:cooldown:${tokenHash}`);
      const secondAuth = await authenticateToken(
        seeded.invites.psychometricOnlyToken,
        seeded.candidateEmails.psychometricOnly
      );

      const oldTokenProbe = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/candidate/sessions/state',
        headers: { authorization: `Bearer ${firstAuth.access_token}` },
      });
      expect(oldTokenProbe.statusCode).toBe(401);

      const newTokenProbe = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/candidate/sessions/state',
        headers: { authorization: `Bearer ${secondAuth.access_token}` },
      });
      expect(newTokenProbe.statusCode).toBe(200);

      // Expired / missing OTP check
      const expiredOtpRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/verify',
        payload: {
          invite_token: seeded.invites.psychometricOnlyToken,
          otp_code: '123456',
        },
      });
      expect(expiredOtpRes.statusCode).toBe(401);
      expect(expiredOtpRes.json().error.code).toBe('OTP_EXPIRED');
    });
  });

  describe('2. Readiness, Coding Sandbox, Psychometric, Proctoring & Recovery', () => {
    it('enforces consent & viewport readiness, isolates hidden cases, executes sandbox code, scores WBPI-40, and handles recovery + idempotency', async () => {
      const tokenHash = sha256Hex(seeded.invites.combinedToken);
      await kv.del(`sb:otp:cooldown:${tokenHash}`);
      await kv.del(`sb:otp:req:${tokenHash}`);

      const { access_token: jwt, session_id: sessionId } = await authenticateToken(
        seeded.invites.combinedToken,
        seeded.candidateEmails.combined
      );

      // Starting before readiness/consent is rejected
      const prematureStart = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/start',
        headers: { authorization: `Bearer ${jwt}` },
      });
      expect(prematureStart.statusCode).toBe(422);
      expect(prematureStart.json().error.code).toBe('CONSENT_REQUIRED');

      // Narrow viewport for CODING/COMBINED is blocked
      const mobileReadiness = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/readiness',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          consent_accepted: true,
          device_info: {
            browser_name: 'Chrome',
            browser_version: '130',
            os_name: 'Android',
            viewport_width: 400,
            viewport_height: 800,
            is_mobile_or_tablet: true,
          },
          readiness_checks: {
            browser_supported: false,
            viewport_ok: false,
            javascript_enabled: true,
            storage_available: true,
            camera_status: 'NOT_REQUIRED',
            mic_status: 'NOT_REQUIRED',
            screen_share_status: 'PASSED',
            network_status: 'OPTIMAL',
            latency_ms: 25,
          },
        },
      });
      expect(mobileReadiness.statusCode).toBe(422);
      expect(mobileReadiness.json().error.code).toBe('SESSION_NOT_READY');

      // Valid desktop readiness
      const okReadiness = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/readiness',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          consent_accepted: true,
          device_info: {
            browser_name: 'Chrome',
            browser_version: '130',
            os_name: 'Windows',
            viewport_width: 1440,
            viewport_height: 900,
            is_mobile_or_tablet: false,
          },
          readiness_checks: {
            browser_supported: true,
            viewport_ok: true,
            javascript_enabled: true,
            storage_available: true,
            camera_status: 'NOT_REQUIRED',
            mic_status: 'NOT_REQUIRED',
            screen_share_status: 'PASSED',
            network_status: 'OPTIMAL',
            latency_ms: 24,
          },
        },
      });
      expect(okReadiness.statusCode).toBe(200);

      // Start session & verify hidden test cases and reference solutions are NEVER exposed
      const startRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/start',
        headers: { authorization: `Bearer ${jwt}` },
      });
      expect(startRes.statusCode).toBe(200);
      const startData = startRes.json().data;
      expect(startData.coding_deadline_at).toBeTruthy();
      expect(startData.coding_questions).toHaveLength(2);
      expect(startData.psychometric_items).toHaveLength(40);

      const q1 = startData.coding_questions[0];
      expect(q1.sample_test_cases).toHaveLength(2);
      expect(q1.hidden_test_case_count).toBe(3);
      for (const variant of q1.variants) {
        expect(variant.reference_solution).toBeUndefined();
        expect(variant.driver_code).toBeUndefined();
      }
      expect(JSON.stringify(startData)).not.toContain('tc-rl-hid-1');

      // Test Compilation Error in Run Sample
      const compileErrRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/run-sample',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code: 'export function evaluateRateLimit( { broken syntax',
        },
      });
      expect(compileErrRes.statusCode).toBe(200);
      expect(compileErrRes.json().data.compile_error).toBeTruthy();

      // Test Runtime Error in Run Sample
      const runtimeErrRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/run-sample',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code:
            'export function evaluateRateLimit(): boolean[] { throw new Error("boom"); }',
        },
      });
      expect(runtimeErrRes.statusCode).toBe(200);
      expect(runtimeErrRes.json().data.sample_results[0].verdict).toBe('RUNTIME_ERROR');

      // Test TLE (Infinite loop killed by sandbox)
      const tleRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/run-sample',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code:
            'export function evaluateRateLimit(): boolean[] { while (true) {} }',
        },
      });
      expect(tleRes.statusCode).toBe(200);
      expect(tleRes.json().data.sample_results[0].verdict).toBe('TLE');

      // Correct TypeScript solution -> Run Sample (only 2 public cases)
      const correctTsSolution = `
export function evaluateRateLimit(
  timestamps: number[],
  windowSize: number,
  limit: number
): boolean[] {
  const allowed: number[] = [];
  let head = 0;
  return timestamps.map((t) => {
    while (head < allowed.length && allowed[head] <= t - windowSize) {
      head += 1;
    }
    if (allowed.length - head < limit) {
      allowed.push(t);
      return true;
    }
    return false;
  });
}
`;
      const runOk = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/run-sample',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code: correctTsSolution,
        },
      });
      expect(runOk.statusCode).toBe(200);
      expect(runOk.json().data.passed_samples).toBe(2);
      expect(runOk.json().data.total_samples).toBe(2);

      // Submit Code -> 202 -> poll until COMPLETED (all 5 public+hidden cases pass, hidden I/O masked!)
      const submitCodeRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/submit',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code: correctTsSolution,
        },
      });
      expect(submitCodeRes.statusCode).toBe(202);
      const subId = submitCodeRes.json().data.submission_id;

      let subData: any;
      for (let i = 0; i < 50; i += 1) {
        const poll = await ctx.app.inject({
          method: 'GET',
          url: `/api/v1/candidate/sessions/coding/submissions/${subId}`,
          headers: { authorization: `Bearer ${jwt}` },
        });
        expect(poll.statusCode).toBe(200);
        subData = poll.json().data;
        if (subData.status === 'COMPLETED') break;
        await new Promise((r) => setTimeout(r, 150));
      }
      expect(subData.status).toBe('COMPLETED');
      expect(subData.passed_cases).toBe(5);
      expect(subData.total_cases).toBe(5);
      expect(subData.hidden_case_count).toBe(3);
      expect(subData.sample_results).toHaveLength(2); // ONLY public sample cases returned
      expect(JSON.stringify(subData)).not.toContain('tc-rl-hid-1');

      // Test Python execution on Q2
      const q2 = startData.coding_questions[1];
      const correctPySolution = `
def merge_maintenance_windows(intervals):
    if not intervals:
        return []
    intervals.sort(key=lambda x: x[0])
    merged = [intervals[0][:]]
    for start, end in intervals[1:]:
        if start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged
`;
      const q2Draft = await ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/candidate/sessions/coding/draft',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q2.question_id,
          language: 'python',
          source_code: correctPySolution,
          marked_for_review: true,
        },
      });
      expect(q2Draft.statusCode).toBe(200);

      const q2Run = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/run-sample',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q2.question_id,
          language: 'python',
          source_code: correctPySolution,
        },
      });
      expect(q2Run.statusCode).toBe(200);
      expect(q2Run.json().data.passed_samples).toBe(2);

      // Save Psychometric Responses
      const psychBatch = startData.psychometric_items.map((item: any) => ({
        item_code: item.item_code,
        dimension_code: item.dimension_code,
        response_value: item.item_type === 'FORCED_CHOICE' ? 'A' : '4',
        latency_ms: 1900,
      }));
      const psychRes = await ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/candidate/sessions/psychometric/responses',
        headers: { authorization: `Bearer ${jwt}` },
        payload: { responses: psychBatch },
      });
      expect(psychRes.statusCode).toBe(200);
      expect(psychRes.json().data.total_answered).toBe(40);

      // Record Proctoring Telemetry
      const proctorRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/proctoring-events',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          events: [
            { event_type: 'TAB_SWITCH', severity: 'LOW', payload: { section: 'CODING' } },
          ],
        },
      });
      expect(proctorRes.statusCode).toBe(202);

      // Session reload recovery via startSession returns saved drafts, submissions & responses
      const recoveryRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/start',
        headers: { authorization: `Bearer ${jwt}` },
      });
      expect(recoveryRes.statusCode).toBe(200);
      expect(recoveryRes.json().data.saved_drafts.length).toBeGreaterThanOrEqual(2);
      expect(recoveryRes.json().data.saved_psychometric_responses).toHaveLength(40);

      // Final Submission with Idempotency-Key
      const idemKey = `submit-${sessionId}`;
      const finalRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/submit',
        headers: {
          authorization: `Bearer ${jwt}`,
          'idempotency-key': idemKey,
        },
        payload: { confirm_incomplete: false, reason: 'CANDIDATE_SUBMIT' },
      });
      expect(finalRes.statusCode).toBe(200);
      expect(finalRes.json().data.coding_questions_submitted).toBe(1);
      expect(finalRes.json().data.psychometric_items_answered).toBe(40);

      // Duplicate submission with identical Idempotency-Key returns same receipt safely
      const dupRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/submit',
        headers: {
          authorization: `Bearer ${jwt}`,
          'idempotency-key': idemKey,
        },
        payload: { confirm_incomplete: false, reason: 'CANDIDATE_SUBMIT' },
      });
      expect(dupRes.statusCode).toBe(200);
      expect(dupRes.json().data.receipt_id).toBe(finalRes.json().data.receipt_id);

      // Verify post-submission mutations are blocked (JWT invalidated & session locked)
      const postEdit = await ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/candidate/sessions/coding/draft',
        headers: { authorization: `Bearer ${jwt}` },
        payload: {
          question_id: q1.question_id,
          language: 'typescript',
          source_code: 'tamper',
        },
      });
      expect(postEdit.statusCode).toBe(401);

      // Verify decoupled AssessmentReport was generated on backend
      const reportRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/v1/dev/reports/${seeded.invites.combinedToken}`,
      });
      expect(reportRes.statusCode).toBe(200);
      const report = reportRes.json().data.report;
      expect(report.coding_score_pct).toBe(50); // 1 of 2 50-pt problems submitted & passed
      expect(report.psychometric_profile.disclaimer_version).toBe('WBPI-v1');
      expect(report.proctoring_summary.integrity_signal).toBe('LOW_SIGNAL');
    });

    it('enforces NoSQL injection protection, deadline expiry, and multi-tenant isolation', async () => {
      // NoSQL $ operator injection rejected
      const nosqlRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/otp/request',
        payload: {
          invite_token: { $ne: '' },
        },
      });
      expect(nosqlRes.statusCode).toBe(400);

      // TenantContext isolation verification
      const otherOrgId = '99999999-9999-4999-8999-999999999999';
      await OrganisationModel.create({
        _id: otherOrgId,
        name: 'Other Tenant Corp',
        slug: 'other-tenant',
      });

      await expect(
        AssessmentCampaignModel.find({}).lean().exec()
      ).rejects.toThrow(/TENANT_CONTEXT_MISSING/);

      const otherCampaigns = await TenantContext.run(otherOrgId, async () =>
        AssessmentCampaignModel.find({}).lean()
      );
      expect(otherCampaigns).toHaveLength(0);

      // Verify expired coding deadline blocks coding submission
      const tokenHash = sha256Hex(seeded.invites.psychometricOnlyToken);
      await kv.del(`sb:otp:cooldown:${tokenHash}`);
      await kv.del(`sb:otp:req:${tokenHash}`);
      const { access_token: psychJwt, session_id: psychSessId } = await authenticateToken(
        seeded.invites.psychometricOnlyToken,
        seeded.candidateEmails.psychometricOnly
      );
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/readiness',
        headers: { authorization: `Bearer ${psychJwt}` },
        payload: {
          consent_accepted: true,
          device_info: {
            browser_name: 'Chrome',
            browser_version: '130',
            os_name: 'Windows',
            viewport_width: 1280,
            viewport_height: 800,
            is_mobile_or_tablet: false,
          },
          readiness_checks: {
            browser_supported: true,
            viewport_ok: true,
            javascript_enabled: true,
            storage_available: true,
            camera_status: 'NOT_REQUIRED',
            mic_status: 'NOT_REQUIRED',
            screen_share_status: 'NOT_REQUIRED',
            network_status: 'OPTIMAL',
            latency_ms: 15,
          },
        },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/start',
        headers: { authorization: `Bearer ${psychJwt}` },
      });

      // Force coding_deadline_at into the past and verify MLE output cap in sandbox
      const runner = new SubprocessSandboxRunner();
      const mleCheck = await runner.execute({
        language: 'typescript',
        source_code: 'console.log("x".repeat(400000));',
        test_cases: [{ test_case_id: 'mle-1', input_data: '', expected_output: 'ok' }],
        time_limit_ms: 2000,
        memory_limit_kb: 262144,
      });
      expect(mleCheck.results[0].verdict).toBe('MLE');

      await TenantContext.run(seeded.organisationId, async () => {
        await AssessmentSessionModel.updateOne(
          { _id: psychSessId },
          { $set: { coding_deadline_at: new Date(Date.now() - 60_000) } }
        );
      });
      const expiredCodingSub = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/candidate/sessions/coding/submit',
        headers: { authorization: `Bearer ${psychJwt}` },
        payload: {
          question_id: '44444444-4444-4444-8444-444444444441',
          language: 'typescript',
          source_code: 'export function f() {}',
        },
      });
      expect(expiredCodingSub.statusCode).toBe(409);
      expect(expiredCodingSub.json().error.code).toBe('SESSION_DEADLINE_EXCEEDED');
    });
  });
});
