import {
  AssessmentReportDTO,
  PsychometricEvaluationDTO,
} from '@signalbench/contracts';
import { scoreWBPI40 } from '@signalbench/psychometric-engine';
import {
  AssessmentModel,
  AssessmentReportModel,
  AssessmentSessionModel,
  CampaignCandidateModel,
  CandidateModel,
  CodeExecutionModel,
  CodingSubmissionModel,
  ProctoringEventModel,
  PsychometricResponseModel,
  PsychometricResultModel,
  QuestionModel,
  SessionRecordingModel,
  ThinkAloudTranscriptModel,
} from '../../db/models';

function analyzeCodeQualityHeuristics(sourceCode: string, passedCases: number, totalCases: number) {
  const lines = sourceCode.split('\n').filter((l) => l.trim().length > 0).length;
  const hasHelperOrType = /function\s+|def\s+|export\s+|Map<|Set<|deque|sorted\(/.test(sourceCode);
  const hasEdgeGuard = /if\s*\(|if\s+not\s+|\.length\s*===?\s*0|len\(/.test(sourceCode);

  const complexityNote =
    passedCases === totalCases && totalCases > 0
      ? 'Passed all public, edge, boundary, and performance stress cases within time limits.'
      : passedCases > 0
        ? `Passed ${passedCases}/${totalCases} cases; inspect remaining edge/performance cases for time or boundary gaps.`
        : 'Did not pass functional test cases; verify algorithm and input parsing.';

  const qualityParts: string[] = [`${lines} non-empty lines`];
  if (hasHelperOrType) qualityParts.push('structured data structures/typing observed');
  if (hasEdgeGuard) qualityParts.push('explicit boundary/empty-input guard present');

  return {
    complexity_notes: complexityNote,
    code_quality_notes: qualityParts.join('; ') + '.',
  };
}

function analyzeThinkAloudTranscripts(
  segments: Array<{ question_id?: string | null; text: string; duration_seconds?: number; recorded_at: Date }>
): NonNullable<AssessmentReportDTO['think_aloud_analysis']> | null {
  if (segments.length === 0) return null;

  const combinedText = segments.map((s) => s.text).join(' ');
  const words = combinedText.trim().split(/\s+/).filter(Boolean);
  const totalWords = words.length;
  const totalSeconds = segments.reduce((sum, s) => sum + (s.duration_seconds || 0), 0);
  const estimatedWpm =
    totalSeconds > 10 ? Math.round((totalWords / totalSeconds) * 60) : Math.min(180, totalWords);

  const conceptRules: Array<[string, RegExp]> = [
    ['Time / Space Complexity', /\b(big[- ]o|o\([^)]+\)|time complexity|space complexity|linear|logarithmic)\b/i],
    ['Data Structures (Map/Set/Stack/Queue)', /\b(hash\s?map|dictionary|set|stack|queue|heap|tree|graph|array)\b/i],
    ['Algorithmic Strategy', /\b(sliding window|two pointer|binary search|dynamic programming|recursion|greedy|bfs|dfs|sort)\b/i],
    ['Edge Cases & Validation', /\b(edge case|empty|null|boundary|overflow|negative|duplicate|constraint)\b/i],
    ['Testing & Verification', /\b(test case|trace|walk through|dry run|verify|debug|return)\b/i],
  ];

  const detectedConcepts = conceptRules
    .filter(([, rx]) => rx.test(combinedText))
    .map(([label]) => label);

  const communicationSummary =
    totalWords >= 40
      ? `Candidate articulated ${totalWords} words across ${segments.length} spoken segment(s) (~${estimatedWpm} WPM)${
          detectedConcepts.length > 0
            ? `, explicitly reasoning about: ${detectedConcepts.join(', ')}.`
            : '.'
        }`
      : `Limited spoken commentary recorded (${totalWords} words across ${segments.length} segment(s)). Follow up in live interview for deeper thought-process walkthrough.`;

  return {
    total_segments: segments.length,
    total_words: totalWords,
    estimated_wpm: estimatedWpm,
    technical_reasoning_concepts: detectedConcepts,
    communication_summary: communicationSummary,
    transcript_excerpt: segments.slice(0, 30).map((s) => ({
      question_id: s.question_id ?? null,
      text: s.text,
      recorded_at: new Date(s.recorded_at).toISOString(),
    })),
  };
}

export async function generateAssessmentReportForSession(sessionId: string): Promise<AssessmentReportDTO> {
  const session = await AssessmentSessionModel.findById(sessionId).lean();
  if (!session) {
    throw new Error(`Session ${sessionId} not found for report generation`);
  }

  const existing = await AssessmentReportModel.findOne({ session_id: sessionId }).lean();
  if (existing) {
    return {
      report_id: existing._id,
      campaign_candidate_id: existing.campaign_candidate_id,
      external_candidate_id: existing.external_candidate_id ?? null,
      coding_evaluation: existing.coding_breakdown ?? null,
      skill_evaluations: (existing.coding_breakdown as any)?.skill_evaluations ?? undefined,
      overall_summary: (existing.coding_breakdown as any)?.overall_summary ?? undefined,
      psychometric_profile: existing.psychometric_profile ?? null,
      think_aloud_analysis: (existing.coding_breakdown as any)?.think_aloud_analysis ?? null,
      recordings: (existing.coding_breakdown as any)?.recordings ?? undefined,
      proctoring_summary: existing.proctoring_summary,
      generated_at: new Date(existing.generated_at).toISOString(),
    };
  }

  const [assessment, campaignCandidate] = await Promise.all([
    AssessmentModel.findById(session.assessment_id).lean(),
    CampaignCandidateModel.findById(session.campaign_candidate_id).lean(),
  ]);
  const candidate = campaignCandidate
    ? await CandidateModel.findById(campaignCandidate.candidate_id).lean()
    : null;

  // 1. Coding Evaluation (strictly separate from psychometric)
  let codingBreakdown: AssessmentReportDTO['coding_evaluation'] = null;
  let codingScorePct: number | null = null;
  const skillBuckets = new Map<
    string,
    { passed: number; total: number; evidenceParts: string[] }
  >();

  if (
    assessment &&
    (assessment.assessment_type === 'CODING' || assessment.assessment_type === 'COMBINED')
  ) {
    const allCodingQuestions = await QuestionModel.find({
      assessment_id: assessment._id,
      category: 'CODING',
    })
      .sort({ display_order: 1 })
      .lean();

    const assignedIds = campaignCandidate?.assigned_question_ids ?? [];
    const questions =
      assignedIds.length > 0
        ? allCodingQuestions.filter((q) => assignedIds.includes(q._id))
        : allCodingQuestions;

    const finalSubmissions = await CodingSubmissionModel.find({
      session_id: sessionId,
      is_final: true,
    })
      .sort({ submitted_at: -1 })
      .lean();

    const executions = await CodeExecutionModel.find({
      submission_id: { $in: finalSubmissions.map((s) => s._id) },
    }).lean();

    let totalPassed = 0;
    let totalCases = 0;
    let totalPublicPassed = 0;
    let totalPublicCases = 0;
    let totalHiddenPassed = 0;
    let totalHiddenCases = 0;
    let totalScoreAwarded = 0;
    let totalMaxScore = 0;
    let compileErrorCount = 0;
    let runtimeErrorCount = 0;
    const allExecTimes: number[] = [];
    let maxMemoryKb = 0;

    const problems = questions.map((q) => {
      const sub = finalSubmissions.find((s) => s.question_id === q._id);
      const qExecs = sub ? executions.filter((e) => e.submission_id === sub._id) : [];

      const qTotalCases = sub?.total_cases || q.test_cases.length;
      const qPassed = sub?.passed_cases ?? 0;
      const qMaxScore = q.max_score ?? 50;
      const qAwarded = sub ? sub.score_awarded : 0;

      const publicExecs = qExecs.filter((e) => !e.is_hidden);
      const hiddenExecs = qExecs.filter((e) => e.is_hidden);
      const publicTotal = publicExecs.length || q.test_cases.filter((t: any) => !t.is_hidden).length;
      const hiddenTotal = hiddenExecs.length || q.test_cases.filter((t: any) => t.is_hidden).length;
      const publicPassed = publicExecs.filter((e) => e.verdict === 'PASSED').length;
      const hiddenPassed = hiddenExecs.filter((e) => e.verdict === 'PASSED').length;

      const qAvgTime =
        qExecs.length > 0
          ? Math.round(qExecs.reduce((s, e) => s + (e.execution_time_ms ?? 0), 0) / qExecs.length)
          : 0;
      const qMaxMem = qExecs.reduce((m, e) => Math.max(m, e.memory_used_kb ?? 0), 0);

      if (sub?.compile_error) compileErrorCount += 1;
      if (sub?.runtime_error || qExecs.some((e) => e.verdict === 'RUNTIME_ERROR')) {
        runtimeErrorCount += 1;
      }
      if (qAvgTime > 0) allExecTimes.push(qAvgTime);
      if (qMaxMem > maxMemoryKb) maxMemoryKb = qMaxMem;

      totalPassed += qPassed;
      totalCases += qTotalCases;
      totalPublicPassed += publicPassed;
      totalPublicCases += publicTotal;
      totalHiddenPassed += hiddenPassed;
      totalHiddenCases += hiddenTotal;
      totalScoreAwarded += qAwarded;
      totalMaxScore += qMaxScore;

      const heuristics = analyzeCodeQualityHeuristics(sub?.source_code ?? '', qPassed, qTotalCases);

      // Evidence-backed skill bucket attribution (strictly from assessed question tags + execution counts)
      for (const tag of q.skill_tags ?? []) {
        const bucket = skillBuckets.get(tag) ?? { passed: 0, total: 0, evidenceParts: [] };
        bucket.passed += qPassed;
        bucket.total += qTotalCases;
        bucket.evidenceParts.push(
          `${q.title}: ${qPassed}/${qTotalCases} tests passed (${publicPassed}/${publicTotal} public, ${hiddenPassed}/${hiddenTotal} hidden)`
        );
        skillBuckets.set(tag, bucket);
      }

      return {
        question_id: q._id,
        title: q.title,
        language: sub?.language ?? null,
        source_code: sub?.source_code ?? '',
        passed_cases: qPassed,
        total_cases: qTotalCases,
        public_passed: publicPassed,
        public_total: publicTotal,
        hidden_passed: hiddenPassed,
        hidden_total: hiddenTotal,
        execution_time_ms: qAvgTime,
        memory_used_kb: qMaxMem,
        compile_error: sub?.compile_error || undefined,
        runtime_error: sub?.runtime_error || undefined,
        complexity_notes: heuristics.complexity_notes,
        code_quality_notes: heuristics.code_quality_notes,
        score_awarded: qAwarded,
        max_score: qMaxScore,
        status: sub?.status ?? 'NOT_SUBMITTED',
      };
    });

    codingScorePct =
      totalMaxScore > 0 ? Math.round((totalScoreAwarded / totalMaxScore) * 100) : 0;

    codingBreakdown = {
      score_pct: codingScorePct,
      passed_cases: totalPassed,
      total_cases: totalCases,
      public_passed: totalPublicPassed,
      public_total: totalPublicCases,
      hidden_passed: totalHiddenPassed,
      hidden_total: totalHiddenCases,
      avg_execution_time_ms:
        allExecTimes.length > 0
          ? Math.round(allExecTimes.reduce((s, t) => s + t, 0) / allExecTimes.length)
          : 0,
      max_memory_used_kb: maxMemoryKb,
      compile_error_count: compileErrorCount,
      runtime_error_count: runtimeErrorCount,
      problems,
    };
  }

  // 2. Psychometric Profile (WBPI-40 — strictly separate & non-diagnostic)
  let psychometricProfile: PsychometricEvaluationDTO | null = null;
  if (
    assessment &&
    (assessment.assessment_type === 'PSYCHOMETRIC' || assessment.assessment_type === 'COMBINED')
  ) {
    const responses = await PsychometricResponseModel.find({ session_id: sessionId }).lean();
    psychometricProfile = scoreWBPI40(
      responses.map((r) => ({
        item_code: r.item_code,
        dimension_code: r.dimension_code,
        response_value: r.response_value,
        latency_ms: r.latency_ms,
      }))
    );

    await PsychometricResultModel.findOneAndUpdate(
      { session_id: sessionId },
      {
        $set: {
          evaluation: psychometricProfile,
          disclaimer_version: psychometricProfile.disclaimer_version,
          computed_at: new Date(),
        },
      },
      { upsert: true, new: true }
    );
  }

  // 3. Proctoring Summary (proportionate, never auto-labeling misconduct)
  const [proctorEvents, transcriptDocs, recordingDocs] = await Promise.all([
    ProctoringEventModel.find({ session_id: sessionId }).lean(),
    ThinkAloudTranscriptModel.find({ session_id: sessionId }).sort({ recorded_at: 1 }).lean(),
    SessionRecordingModel.find({ session_id: sessionId }).lean(),
  ]);
  const thinkAloudAnalysis = analyzeThinkAloudTranscripts(
    transcriptDocs.map((t) => ({
      question_id: t.question_id ?? null,
      text: String(t.text ?? ''),
      duration_seconds: Number(t.duration_seconds ?? 0),
      recorded_at: new Date(t.recorded_at ?? t.created_at),
    }))
  );
  const recordingsList = recordingDocs.map((rec) => ({
    recording_id: rec._id,
    stream_type: rec.stream_type as 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO',
    mime_type: rec.mime_type,
    storage_provider: rec.storage_provider as 'azure-blob' | 'local-blob-store',
    blob_path: rec.blob_path,
    size_bytes: rec.size_bytes,
    duration_seconds: rec.duration_seconds,
    recorded_at: new Date(rec.updated_at ?? rec.created_at).toISOString(),
  }));
  const eventCounts: Record<string, number> = {};
  let highCount = 0;
  let mediumCount = 0;

  for (const ev of proctorEvents) {
    eventCounts[ev.event_type] = (eventCounts[ev.event_type] ?? 0) + 1;
    if (ev.severity === 'HIGH') highCount += 1;
    if (ev.severity === 'MEDIUM') mediumCount += 1;
  }

  let integritySignal: 'CLEAN' | 'LOW_SIGNAL' | 'REVIEW_RECOMMENDED' = 'CLEAN';
  let reviewNote = 'No notable proctoring interruptions recorded during the session.';
  if (highCount >= 2 || mediumCount >= 4) {
    integritySignal = 'REVIEW_RECOMMENDED';
    reviewNote =
      'Multiple focus or capture interruptions were recorded. Review event timeline before drawing conclusions; network drops or browser notifications can trigger events.';
  } else if (proctorEvents.length > 0) {
    integritySignal = 'LOW_SIGNAL';
    reviewNote =
      'Minor focus or connectivity events were logged; not indicative of misconduct on their own.';
  }

  const proctoringSummary = {
    integrity_signal: integritySignal,
    event_counts: eventCounts,
    review_note: reviewNote,
  };

  // 4. Skill-wise evidence ratings (strictly grounded in assessed execution evidence)
  const skillEvaluations = Array.from(skillBuckets.entries()).map(([skillName, b]) => {
    const pct = b.total > 0 ? Math.round((b.passed / b.total) * 100) : 0;
    const rating: 'STRONG' | 'PROFICIENT' | 'DEVELOPING' | 'NEEDS_REVIEW' =
      pct >= 85 ? 'STRONG' : pct >= 65 ? 'PROFICIENT' : pct >= 40 ? 'DEVELOPING' : 'NEEDS_REVIEW';
    return {
      skill_name: skillName,
      score_pct: pct,
      rating,
      evidence: b.evidenceParts.join(' | '),
    };
  });

  const strengths: string[] = [];
  const gaps: string[] = [];
  const followUpTopics: string[] = [];

  for (const se of skillEvaluations) {
    if (se.score_pct >= 75) {
      strengths.push(`${se.skill_name}: ${se.score_pct}% test-case pass rate (${se.evidence}).`);
    } else {
      gaps.push(`${se.skill_name}: ${se.score_pct}% test-case pass rate (${se.evidence}).`);
      followUpTopics.push(`Walk through edge-case handling and time/space trade-offs in ${se.skill_name}.`);
    }
  }
  if (psychometricProfile) {
    followUpTopics.push(
      `Explore collaboration and pace preferences in live team scenarios (${psychometricProfile.behavioural_summary[0] ?? 'balanced profile'}).`
    );
  }
  if (followUpTopics.length === 0) {
    followUpTopics.push('Deep-dive on system architecture trade-offs and production debugging scenarios.');
  }

  const overallSummary = {
    performance_summary:
      codingBreakdown !== null
        ? `Achieved ${codingScorePct}% across ${codingBreakdown.problems.length} coding problem(s) (${codingBreakdown.passed_cases}/${codingBreakdown.total_cases} total test cases passed).`
        : 'Psychometric workplace behavioural inventory completed.',
    strengths,
    identified_gaps: gaps,
    interview_validation_areas:
      gaps.length > 0
        ? gaps.map((g) => `Validate practical depth in ${g.split(':')[0]}`)
        : ['Verify architectural scalability and code maintainability in live discussion'],
    follow_up_topics: followUpTopics,
    evidence_separation_notice:
      'Objective execution metrics are separated from rule-based/AI summaries and non-diagnostic behavioural preferences. Human reviewers remain the final decision makers.',
  };

  const reportDoc = await AssessmentReportModel.create({
    campaign_candidate_id: session.campaign_candidate_id,
    session_id: sessionId,
    external_candidate_id: candidate?.external_candidate_id ?? null,
    coding_score_pct: codingScorePct,
    coding_breakdown: codingBreakdown
      ? {
          ...codingBreakdown,
          skill_evaluations: skillEvaluations,
          overall_summary: overallSummary,
          think_aloud_analysis: thinkAloudAnalysis,
          recordings: recordingsList,
        }
      : {
          skill_evaluations: skillEvaluations,
          overall_summary: overallSummary,
          think_aloud_analysis: thinkAloudAnalysis,
          recordings: recordingsList,
        },
    psychometric_profile: psychometricProfile,
    proctoring_summary: proctoringSummary,
    generated_at: new Date(),
  });

  await CampaignCandidateModel.updateOne(
    { _id: session.campaign_candidate_id },
    { $set: { status: 'REPORT_READY' } }
  );

  return {
    report_id: reportDoc._id,
    campaign_candidate_id: reportDoc.campaign_candidate_id,
    external_candidate_id: reportDoc.external_candidate_id ?? null,
    coding_evaluation: codingBreakdown,
    skill_evaluations: skillEvaluations,
    overall_summary: overallSummary,
    psychometric_profile: psychometricProfile,
    think_aloud_analysis: thinkAloudAnalysis,
    recordings: recordingsList,
    proctoring_summary: proctoringSummary,
    generated_at: new Date(reportDoc.generated_at).toISOString(),
  };
}
