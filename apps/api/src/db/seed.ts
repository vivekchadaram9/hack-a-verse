import crypto from 'node:crypto';
import {
  AssessmentCampaignModel,
  AssessmentModel,
  AssessmentReportModel,
  AssessmentSessionModel,
  CampaignCandidateModel,
  CandidateModel,
  OrganisationModel,
  QuestionModel,
  UserModel,
} from './models';
import { TenantContext } from './tenantContext';
import { hashPassword, sha256Hex } from '../shared/crypto';

export interface SeededDemoData {
  organisationId: string;
  campaignId: string;
  assessmentIds: {
    combined: string;
    codingOnly: string;
    psychometricOnly: string;
  };
  invites: {
    combinedToken: string;
    codingOnlyToken: string;
    psychometricOnlyToken: string;
    expiredToken: string;
    submittedToken: string;
  };
  candidateEmails: {
    combined: string;
    codingOnly: string;
    psychometricOnly: string;
  };
}

const DEMO_ORG_ID = '11111111-1111-4111-8111-111111111111';
const DEMO_CAMP_COMBINED_ID = '22222222-2222-4222-8222-222222222221';
const DEMO_CAMP_CODING_ID = '22222222-2222-4222-8222-222222222222';
const DEMO_CAMP_PSYCH_ID = '22222222-2222-4222-8222-222222222223';

export async function seedDemoAssessmentData(): Promise<SeededDemoData> {
  const existingOrg = await OrganisationModel.findById(DEMO_ORG_ID).lean();
  const tokens = {
    combinedToken: 'demo-combined-invite-token-2026',
    codingOnlyToken: 'demo-coding-invite-token-2026',
    psychometricOnlyToken: 'demo-psych-invite-token-2026',
    expiredToken: 'demo-expired-invite-token-2026',
    submittedToken: 'demo-submitted-invite-token-2026',
  };

  if (existingOrg) {
    return {
      organisationId: DEMO_ORG_ID,
      campaignId: DEMO_CAMP_COMBINED_ID,
      assessmentIds: {
        combined: '33333333-3333-4333-8333-333333333331',
        codingOnly: '33333333-3333-4333-8333-333333333332',
        psychometricOnly: '33333333-3333-4333-8333-333333333333',
      },
      invites: tokens,
      candidateEmails: {
        combined: 'jordan.taylor@example.com',
        codingOnly: 'priya.nair@example.com',
        psychometricOnly: 'alex.rivera@example.com',
      },
    };
  }

  await OrganisationModel.create({
    _id: DEMO_ORG_ID,
    name: 'Acme Cloud Engineering',
    slug: 'acme-cloud',
    industry: 'Cloud Infrastructure',
    plan_tier: 'ENTERPRISE',
    data_retention_days: 180,
    support_email: 'talent-support@acmecloud.example.com',
    status: 'ACTIVE',
  });

  await TenantContext.run(DEMO_ORG_ID, async () => {
    // Campaigns
    await AssessmentCampaignModel.create([
      {
        _id: DEMO_CAMP_COMBINED_ID,
        created_by: 'recruiter-01',
        title: 'Senior Backend & Platform Engineer',
        department: 'Platform Infrastructure',
        target_seniority: 'SENIOR',
        status: 'ACTIVE',
        skill_tags_index: ['TypeScript', 'Python', 'Algorithms', 'Rate Limiting'],
      },
      {
        _id: DEMO_CAMP_CODING_ID,
        created_by: 'recruiter-01',
        title: 'Systems Software Engineer — Algorithms',
        department: 'Core Systems',
        target_seniority: 'MID',
        status: 'ACTIVE',
        skill_tags_index: ['TypeScript', 'Python', 'Intervals'],
      },
      {
        _id: DEMO_CAMP_PSYCH_ID,
        created_by: 'recruiter-01',
        title: 'Engineering Team Collaboration Inventory',
        department: 'Product Engineering',
        target_seniority: 'MID',
        status: 'ACTIVE',
        skill_tags_index: ['Behavioural', 'Collaboration'],
      },
    ]);

    const combinedAssessId = '33333333-3333-4333-8333-333333333331';
    const codingAssessId = '33333333-3333-4333-8333-333333333332';
    const psychAssessId = '33333333-3333-4333-8333-333333333333';

    await AssessmentModel.create([
      {
        _id: combinedAssessId,
        campaign_id: DEMO_CAMP_COMBINED_ID,
        assessment_type: 'COMBINED',
        title: 'Senior Backend Coding + WBPI-40 Assessment',
        status: 'READY',
        configuration: {
          difficulty: 'MEDIUM',
          coding_duration_minutes: 45,
          psychometric_soft_minutes: 15,
          allowed_languages: ['typescript', 'python'],
          enable_camera_proctoring: false,
          enable_mic_check: false,
          enable_screen_share: true,
          enable_tab_monitoring: true,
          max_tab_switches_warning: 3,
          pass_threshold_pct: 60,
          auto_submit_on_expiry: true,
          allow_question_flagging: true,
        },
      },
      {
        _id: codingAssessId,
        campaign_id: DEMO_CAMP_CODING_ID,
        assessment_type: 'CODING',
        title: 'Core Algorithms Coding Challenge',
        status: 'READY',
        configuration: {
          difficulty: 'MEDIUM',
          coding_duration_minutes: 30,
          psychometric_soft_minutes: 0,
          allowed_languages: ['typescript', 'python'],
          enable_camera_proctoring: true,
          enable_mic_check: true,
          enable_screen_share: true,
          enable_tab_monitoring: true,
          max_tab_switches_warning: 3,
          pass_threshold_pct: 60,
          auto_submit_on_expiry: true,
          allow_question_flagging: true,
        },
      },
      {
        _id: psychAssessId,
        campaign_id: DEMO_CAMP_PSYCH_ID,
        assessment_type: 'PSYCHOMETRIC',
        title: 'Workplace Behavioural Preferences Inventory (WBPI-40)',
        status: 'READY',
        configuration: {
          difficulty: 'MIXED',
          coding_duration_minutes: 0,
          psychometric_soft_minutes: 15,
          allowed_languages: [],
          enable_camera_proctoring: false,
          enable_mic_check: false,
          enable_screen_share: false,
          enable_tab_monitoring: true,
          max_tab_switches_warning: 5,
          pass_threshold_pct: 0,
          auto_submit_on_expiry: false,
          allow_question_flagging: false,
        },
      },
    ]);

    const q1Id = '44444444-4444-4444-8444-444444444441';
    const q2Id = '44444444-4444-4444-8444-444444444442';
    const q3Id = '44444444-4444-4444-8444-444444444443';

    const rateLimiterQuestion = {
      title: 'Sliding Window Rate Limiter',
      prompt_markdown: `Design a deterministic **Sliding Window Rate Limiter** evaluator.

Given a sorted array of incoming request timestamps \`timestamps\` (in seconds, non-decreasing), a window size \`windowSize\` (in seconds), and a maximum allowed count \`limit\`, return an array of booleans where index \`i\` is \`true\` if request \`i\` is **allowed**, and \`false\` if it is **rate-limited**.

A request at timestamp \`t\` is allowed if the number of **already-allowed** requests in the half-open interval \`(t - windowSize, t]\` is strictly less than \`limit\`. Rejected requests do **not** consume quota.`,
      difficulty: 'MEDIUM',
      max_score: 50,
      display_order: 1,
      skill_tags: ['Sliding Window', 'Queue', 'Rate Limiting'],
      constraints: [
        '0 <= timestamps.length <= 100,000',
        '1 <= windowSize <= 10^6',
        '1 <= limit <= 10^4',
        'timestamps[i] <= timestamps[i + 1]',
      ],
      input_format: 'JSON object: { "timestamps": number[], "windowSize": number, "limit": number }',
      output_format: 'JSON array of booleans (e.g. [true, true, false, true])',
      status: 'APPROVED',
      variants: [
        {
          variant_id: crypto.randomUUID(),
          language: 'typescript',
          starter_code: `export function evaluateRateLimit(
  timestamps: number[],
  windowSize: number,
  limit: number
): boolean[] {
  // Write your solution here
  return [];
}
`,
          driver_code: `import fs from 'node:fs';
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const res = evaluateRateLimit(input.timestamps, input.windowSize, input.limit);
console.log(JSON.stringify(res));
`,
          time_limit_ms: 2000,
          memory_limit_kb: 262144,
        },
        {
          variant_id: crypto.randomUUID(),
          language: 'python',
          starter_code: `def evaluate_rate_limit(timestamps: list[int], window_size: int, limit: int) -> list[bool]:
    # Write your solution here
    return []
`,
          driver_code: `import json, sys
data = json.loads(sys.stdin.read())
res = evaluate_rate_limit(data["timestamps"], data["windowSize"], data["limit"])
print(json.dumps(res, separators=(",", ":")))
`,
          time_limit_ms: 2000,
          memory_limit_kb: 262144,
        },
      ],
      test_cases: [
        {
          test_case_id: 'tc-rl-pub-1',
          input_data: '{"timestamps":[1,2,3,6,7],"windowSize":5,"limit":2}',
          expected_output: '[true,true,false,true,true]',
          is_hidden: false,
          weight: 1,
          explanation:
            'Requests at t=1 and t=2 are allowed. At t=3, window (-2, 3] already has 2 allowed requests -> false. At t=6, window (1, 6] has only t=2 -> true.',
          display_order: 1,
        },
        {
          test_case_id: 'tc-rl-pub-2',
          input_data: '{"timestamps":[10,10,10,10],"windowSize":1,"limit":3}',
          expected_output: '[true,true,true,false]',
          is_hidden: false,
          weight: 1,
          explanation: 'Burst of 4 requests at identical timestamp with limit 3 rejects only the 4th.',
          display_order: 2,
        },
        {
          test_case_id: 'tc-rl-hid-1',
          input_data: '{"timestamps":[],"windowSize":10,"limit":5}',
          expected_output: '[]',
          is_hidden: true,
          weight: 2,
          display_order: 3,
        },
        {
          test_case_id: 'tc-rl-hid-2',
          input_data: '{"timestamps":[1,1,1,6,6,7,11],"windowSize":5,"limit":2}',
          expected_output: '[true,true,false,true,true,false,true]',
          is_hidden: true,
          weight: 2,
          display_order: 4,
        },
        {
          test_case_id: 'tc-rl-hid-3',
          input_data: '{"timestamps":[0,4,5,9,10,14],"windowSize":5,"limit":1}',
          expected_output: '[true,false,true,false,true,false]',
          is_hidden: true,
          weight: 2,
          display_order: 5,
        },
      ],
    };

    const mergeWindowsQuestion = {
      title: 'Merge Maintenance Windows',
      prompt_markdown: `Given an array of scheduled maintenance intervals \`intervals\`, where each interval is \`[start, end]\` with \`start <= end\`, merge all overlapping or touching intervals and return the merged list sorted by start time.

Two intervals \`[a, b]\` and \`[c, d]\` (with \`a <= c\`) overlap or touch if \`c <= b\`.`,
      difficulty: 'EASY',
      max_score: 50,
      display_order: 2,
      skill_tags: ['Sorting', 'Intervals'],
      constraints: [
        '0 <= intervals.length <= 50,000',
        'intervals[i].length == 2',
        '0 <= start <= end <= 10^9',
      ],
      input_format: 'JSON object: { "intervals": [number, number][] }',
      output_format: 'JSON array of merged [start, end] pairs',
      status: 'APPROVED',
      variants: [
        {
          variant_id: crypto.randomUUID(),
          language: 'typescript',
          starter_code: `export function mergeMaintenanceWindows(
  intervals: Array<[number, number]>
): Array<[number, number]> {
  // Write your solution here
  return [];
}
`,
          driver_code: `import fs from 'node:fs';
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const res = mergeMaintenanceWindows(input.intervals);
console.log(JSON.stringify(res));
`,
          time_limit_ms: 2000,
          memory_limit_kb: 262144,
        },
        {
          variant_id: crypto.randomUUID(),
          language: 'python',
          starter_code: `def merge_maintenance_windows(intervals: list[list[int]]) -> list[list[int]]:
    # Write your solution here
    return []
`,
          driver_code: `import json, sys
data = json.loads(sys.stdin.read())
res = merge_maintenance_windows(data["intervals"])
print(json.dumps(res, separators=(",", ":")))
`,
          time_limit_ms: 2000,
          memory_limit_kb: 262144,
        },
      ],
      test_cases: [
        {
          test_case_id: 'tc-mw-pub-1',
          input_data: '{"intervals":[[1,3],[2,6],[8,10],[15,18]]}',
          expected_output: '[[1,6],[8,10],[15,18]]',
          is_hidden: false,
          weight: 1,
          explanation: '[1,3] and [2,6] overlap and merge into [1,6].',
          display_order: 1,
        },
        {
          test_case_id: 'tc-mw-pub-2',
          input_data: '{"intervals":[[5,10],[1,4],[4,5]]}',
          expected_output: '[[1,10]]',
          is_hidden: false,
          weight: 1,
          explanation: 'Intervals are unsorted and touch at 4 and 5, forming [1,10].',
          display_order: 2,
        },
        {
          test_case_id: 'tc-mw-hid-1',
          input_data: '{"intervals":[]}',
          expected_output: '[]',
          is_hidden: true,
          weight: 2,
          display_order: 3,
        },
        {
          test_case_id: 'tc-mw-hid-2',
          input_data: '{"intervals":[[1,10],[2,3],[4,8]]}',
          expected_output: '[[1,10]]',
          is_hidden: true,
          weight: 2,
          display_order: 4,
        },
      ],
    };

    await QuestionModel.create([
      {
        _id: q1Id,
        assessment_id: combinedAssessId,
        category: 'CODING',
        question_type: 'ALGORITHM',
        ...rateLimiterQuestion,
      },
      {
        _id: q2Id,
        assessment_id: combinedAssessId,
        category: 'CODING',
        question_type: 'ALGORITHM',
        ...mergeWindowsQuestion,
      },
      {
        _id: q3Id,
        assessment_id: codingAssessId,
        category: 'CODING',
        question_type: 'ALGORITHM',
        ...rateLimiterQuestion,
        display_order: 1,
      },
    ]);

    // Candidates & Invites
    const c1Id = '55555555-5555-4555-8555-555555555551';
    const c2Id = '55555555-5555-4555-8555-555555555552';
    const c3Id = '55555555-5555-4555-8555-555555555553';
    const c4Id = '55555555-5555-4555-8555-555555555554';
    const c5Id = '55555555-5555-4555-8555-555555555555';

    await CandidateModel.create([
      {
        _id: c1Id,
        email_lower: 'jordan.taylor@example.com',
        full_name: 'Jordan Taylor',
        full_name_lower: 'jordan taylor',
        external_candidate_id: 'ATS-CAND-1042',
      },
      {
        _id: c2Id,
        email_lower: 'priya.nair@example.com',
        full_name: 'Priya Nair',
        full_name_lower: 'priya nair',
        external_candidate_id: 'ATS-CAND-1043',
      },
      {
        _id: c3Id,
        email_lower: 'alex.rivera@example.com',
        full_name: 'Alex Rivera',
        full_name_lower: 'alex rivera',
        external_candidate_id: 'ATS-CAND-1044',
      },
      {
        _id: c4Id,
        email_lower: 'expired.candidate@example.com',
        full_name: 'Morgan Expired',
        full_name_lower: 'morgan expired',
        external_candidate_id: 'ATS-CAND-1045',
      },
      {
        _id: c5Id,
        email_lower: 'completed.candidate@example.com',
        full_name: 'Casey Completed',
        full_name_lower: 'casey completed',
        external_candidate_id: 'ATS-CAND-1046',
      },
    ]);

    const futureExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const pastExpiry = new Date(Date.now() - 24 * 60 * 60 * 1000);

    await CampaignCandidateModel.create([
      {
        _id: '66666666-6666-4666-8666-666666666661',
        campaign_id: DEMO_CAMP_COMBINED_ID,
        candidate_id: c1Id,
        invite_token_hash: sha256Hex(tokens.combinedToken),
        expires_at: futureExpiry,
        status: 'INVITED',
      },
      {
        _id: '66666666-6666-4666-8666-666666666662',
        campaign_id: DEMO_CAMP_CODING_ID,
        candidate_id: c2Id,
        invite_token_hash: sha256Hex(tokens.codingOnlyToken),
        expires_at: futureExpiry,
        status: 'INVITED',
      },
      {
        _id: '66666666-6666-4666-8666-666666666663',
        campaign_id: DEMO_CAMP_PSYCH_ID,
        candidate_id: c3Id,
        invite_token_hash: sha256Hex(tokens.psychometricOnlyToken),
        expires_at: futureExpiry,
        status: 'INVITED',
      },
      {
        _id: '66666666-6666-4666-8666-666666666664',
        campaign_id: DEMO_CAMP_COMBINED_ID,
        candidate_id: c4Id,
        invite_token_hash: sha256Hex(tokens.expiredToken),
        expires_at: pastExpiry,
        status: 'EXPIRED',
      },
      {
        _id: '66666666-6666-4666-8666-666666666665',
        campaign_id: DEMO_CAMP_COMBINED_ID,
        candidate_id: c5Id,
        invite_token_hash: sha256Hex(tokens.submittedToken),
        expires_at: futureExpiry,
        assigned_assessment_type: 'COMBINED',
        status: 'REPORT_READY',
      },
    ]);

    await UserModel.create({
      _id: 'recruiter-01',
      role: 'ORG_ADMIN',
      email_lower: 'recruiter@acmecloud.example.com',
      full_name: 'Sana Patel',
      password_hash: hashPassword('SignalBenchDemo!2026'),
      status: 'ACTIVE',
      last_login_at: new Date(),
    });

    const sampleSessionId = '77777777-7777-4777-8777-777777777775';
    await AssessmentSessionModel.create({
      _id: sampleSessionId,
      campaign_candidate_id: '66666666-6666-4666-8666-666666666665',
      assessment_id: combinedAssessId,
      consent_accepted_at: new Date(Date.now() - 3600_000),
      started_at: new Date(Date.now() - 3200_000),
      submitted_at: new Date(Date.now() - 600_000),
      submission_reason: 'CANDIDATE_SUBMIT',
      status: 'SUBMITTED',
    });

    await AssessmentReportModel.create({
      _id: '88888888-8888-4888-8888-888888888885',
      campaign_candidate_id: '66666666-6666-4666-8666-666666666665',
      session_id: sampleSessionId,
      external_candidate_id: 'WEL-CAND-905',
      coding_score_pct: 92,
      coding_breakdown: {
        score_pct: 92,
        passed_cases: 11,
        total_cases: 12,
        public_passed: 4,
        public_total: 4,
        hidden_passed: 7,
        hidden_total: 8,
        avg_execution_time_ms: 18,
        max_memory_used_kb: 16384,
        compile_error_count: 0,
        runtime_error_count: 0,
        problems: [
          {
            question_id: '44444444-4444-4444-8444-444444444441',
            title: 'Sliding-Window API Rate Limiter',
            language: 'typescript',
            source_code:
              'export function allowRequests(timestamps: number[], windowSec: number, limit: number): boolean[] {\n  const q: number[] = [];\n  let head = 0;\n  return timestamps.map((t) => {\n    while (head < q.length && q[head] < t - windowSec + 1) head++;\n    if (q.length - head < limit) { q.push(t); return true; }\n    return false;\n  });\n}',
            passed_cases: 6,
            total_cases: 6,
            public_passed: 2,
            public_total: 2,
            hidden_passed: 4,
            hidden_total: 4,
            execution_time_ms: 16,
            memory_used_kb: 16384,
            complexity_notes: 'Passed all public, edge, boundary, and performance cases in O(n) amortized time.',
            code_quality_notes: '9 non-empty lines; explicit queue pointer eviction.',
            score_awarded: 50,
            max_score: 50,
            status: 'COMPLETED',
          },
          {
            question_id: '44444444-4444-4444-8444-444444444442',
            title: 'Merge Overlapping Maintenance Windows',
            language: 'typescript',
            source_code:
              'export function mergeWindows(intervals: number[][]): number[][] {\n  if (!intervals.length) return [];\n  const s = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out = [s[0]];\n  for (let i = 1; i < s.length; i++) {\n    if (s[i][0] <= out[out.length - 1][1]) out[out.length - 1][1] = Math.max(out[out.length - 1][1], s[i][1]);\n    else out.push(s[i]);\n  }\n  return out;\n}',
            passed_cases: 5,
            total_cases: 6,
            public_passed: 2,
            public_total: 2,
            hidden_passed: 3,
            hidden_total: 4,
            execution_time_ms: 21,
            memory_used_kb: 16384,
            complexity_notes: 'Passed 5/6 cases; missed 1 tie-break sorting edge case.',
            code_quality_notes: '10 non-empty lines; clean early empty-input guard.',
            score_awarded: 42,
            max_score: 50,
            status: 'COMPLETED',
          },
        ],
        skill_evaluations: [
          {
            skill_name: 'Algorithms & Data Structures',
            score_pct: 92,
            rating: 'STRONG',
            evidence: 'Sliding-Window API Rate Limiter: 6/6 tests passed; Merge Windows: 5/6 tests passed.',
          },
          {
            skill_name: 'TypeScript',
            score_pct: 92,
            rating: 'STRONG',
            evidence: 'Zero compile errors, 18ms average execution latency across 12 test cases.',
          },
        ],
        overall_summary: {
          performance_summary: 'Achieved 92% across 2 coding problems (11/12 total test cases passed).',
          strengths: ['Strong O(n) queue-based window design with zero compilation/runtime errors.'],
          identified_gaps: ['Minor sorting tie-break missed in 1 hidden boundary case on Merge Windows.'],
          interview_validation_areas: ['Walk through memory vs. latency trade-offs for distributed rate limiters.'],
          follow_up_topics: [
            'Discuss Redis Lua scripting for multi-node rate limiting.',
            'Explore collaboration preferences in high-cadence incident response.',
          ],
          evidence_separation_notice:
            'Objective execution metrics are separated from rule-based summaries and non-diagnostic behavioural preferences. Human reviewers remain the final decision makers.',
        },
      },
      psychometric_profile: {
        disclaimer_version: 'WBPI-v1',
        disclaimer:
          'This Workplace Behavioural Preferences Inventory (WBPI-40) reflects self-reported workplace preferences and tendencies, not clinical diagnoses, personality disorders, or definitive predictors of job performance.',
        limitations: [
          'Self-reported preferences describe how a candidate tends to approach work situations, not technical skill or ability.',
          'Results should be used strictly as one contextual input alongside structured interviews.',
        ],
        items_answered: 40,
        items_total: 40,
        consistency_index: 88,
        consistency_flag: 'CONSISTENT',
        median_latency_ms: 4200,
        dimensions: {
          DOM: { dimension: 'DOM', label: 'Assertiveness & Direction', score: 68, band: 'HIGH', pole_description: 'Directive, decisive, comfortable setting direction' },
          EXT: { dimension: 'EXT', label: 'Social Interaction & Expression', score: 54, band: 'BALANCED', pole_description: 'Adapts smoothly between collaborative workshops and solo focus' },
          PAT: { dimension: 'PAT', label: 'Pace & Tempo Preference', score: 42, band: 'BALANCED', pole_description: 'Adaptive tempo across sprint bursts and steady execution' },
          FRM: { dimension: 'FRM', label: 'Structure & Process Orientation', score: 74, band: 'HIGH', pole_description: 'Process-driven, thorough, values clear standards and compliance' },
          DEC: { dimension: 'DEC', label: 'Decision-Making Style', score: 81, band: 'HIGH', pole_description: 'Analytical, evidence-first, systematically weighs trade-offs' },
          ADP: { dimension: 'ADP', label: 'Adaptability & Change Comfort', score: 62, band: 'BALANCED', pole_description: 'Open to planned transitions when rationale is clear' },
          LED: { dimension: 'LED', label: 'Ownership & Leadership Tendency', score: 71, band: 'HIGH', pole_description: 'Proactively coordinates initiatives and delegates outcomes' },
          COL: { dimension: 'COL', label: 'Collaboration & Alignment', score: 66, band: 'HIGH', pole_description: 'High-alignment co-creator who values shared checkpoints' },
        },
        behavioural_summary: [
          'Decision-Making Style (HIGH): Analytical, evidence-first, systematically weighs trade-offs.',
          'Structure & Process Orientation (HIGH): Process-driven, thorough, values clear standards.',
        ],
        computed_at: new Date(Date.now() - 590_000).toISOString(),
      },
      proctoring_summary: {
        integrity_signal: 'CLEAN',
        event_counts: {},
        review_note: 'No notable proctoring interruptions recorded during the session.',
      },
      shortlist_status: 'SHORTLISTED',
      generated_at: new Date(Date.now() - 580_000),
    });
  });

  return {
    organisationId: DEMO_ORG_ID,
    campaignId: DEMO_CAMP_COMBINED_ID,
    assessmentIds: {
      combined: '33333333-3333-4333-8333-333333333331',
      codingOnly: '33333333-3333-4333-8333-333333333332',
      psychometricOnly: '33333333-3333-4333-8333-333333333333',
    },
    invites: tokens,
    candidateEmails: {
      combined: 'jordan.taylor@example.com',
      codingOnly: 'priya.nair@example.com',
      psychometricOnly: 'alex.rivera@example.com',
    },
  };
}
