'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  normalizeLanguageCode,
  type AllowedLanguage,
  type CandidateSessionStartDTO,
  type CandidateSubmissionSummaryDTO,
  type PsychometricItemDTO,
} from '@signalbench/contracts';
import { CandidateHeader } from '@/components/CandidateHeader';
import { CodingWorkspace } from '@/components/CodingWorkspace';
import {
  ExamOverviewModal,
  HelpRulesModal,
  ScreenShareInterruptedModal,
} from '@/components/ExamModals';
import { PsychometricWorkspace } from '@/components/PsychometricWorkspace';
import {
  ApiClientError,
  candidateApi,
  clearCandidateToken,
  getCandidateToken,
} from '@/lib/api';
import { useMediaContext } from '@/lib/MediaContext';
import { ProctoringReporter } from '@/lib/proctoring';
import {
  clearQueuedPsychResponses,
  enqueuePsychResponse,
  getQueuedPsychResponses,
  loadLocalDraft,
  purgeSessionLocalData,
  saveCompletionReceipt,
  saveLocalDraft,
} from '@/lib/recovery';

export default function ActiveExamPage() {
  const params = useParams<{ inviteToken: string }>();
  const router = useRouter();
  const inviteToken = decodeURIComponent(params.inviteToken);

  const {
    screenShareActive,
    cameraActive,
    micActive,
    recordingActive,
    acquireScreenShare,
    startSessionRecording,
    stopSessionRecording,
    onScreenShareEnded,
    onCameraEnded,
    stopAllMedia,
  } = useMediaContext();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<CandidateSessionStartDTO | null>(null);
  const [campaignTitle, setCampaignTitle] = useState('WelHire Test Labs Assessment');
  const [supportEmail, setSupportEmail] = useState('support@welhire.local');

  const [activeSection, setActiveSection] = useState<'CODING' | 'PSYCHOMETRIC'>('CODING');
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);

  // Per-question selected language & code map (`${questionId}:${language}` -> code)
  const [langByQuestion, setLangByQuestion] = useState<Record<string, AllowedLanguage>>({});
  const [codeMap, setCodeMap] = useState<Record<string, string>>({});
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<Set<string>>(new Set());
  const [submissionsByQuestion, setSubmissionsByQuestion] = useState<
    Record<string, CandidateSubmissionSummaryDTO>
  >({});

  // Psychometric state
  const [psychResponses, setPsychResponses] = useState<Record<string, string>>({});
  const [psychSaveStatus, setPsychSaveStatus] = useState<'saved' | 'saving' | 'queued'>('saved');

  // Timer & Connectivity
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [deadlineExpired, setDeadlineExpired] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState('All changes saved');

  // Interactive operations & modals
  const [runningSample, setRunningSample] = useState(false);
  const [submittingCode, setSubmittingCode] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [submissionTimeoutWarning, setSubmissionTimeoutWarning] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [screenShareModalOpen, setScreenShareModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [thinkAloudActive, setThinkAloudActive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lastSpokenAt, setLastSpokenAt] = useState<number>(() => Date.now());
  const [silencePrompt, setSilencePrompt] = useState(false);

  const proctoringRef = useRef<ProctoringReporter | null>(null);
  const draftDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmitFiredRef = useRef(false);
  const speechQueueRef = useRef<
    Array<{ question_id?: string | null; text: string; duration_seconds?: number; recorded_at: string }>
  >([]);
  const speechSegmentStartRef = useRef<number>(Date.now());
  const activeQuestionIdRef = useRef<string | null>(null);

  // Initial Session Load & Recovery
  useEffect(() => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt) {
      router.replace(`/assess/${encodeURIComponent(inviteToken)}/verify`);
      return;
    }

    const proctor = new ProctoringReporter(jwt);
    proctoringRef.current = proctor;

    let mounted = true;
    Promise.all([candidateApi.startSession(jwt), candidateApi.getInvitation(inviteToken).catch(() => null)])
      .then(([sess, inv]) => {
        if (!mounted) return;
        if (inv) {
          setCampaignTitle(inv.campaign_title);
          setSupportEmail(inv.support_email);
        }

        const offset = Date.parse(sess.server_time) - Date.now();
        setServerClockOffsetMs(offset);

        // Initialize coding state (server drafts + localStorage recovery)
        const initialLangs: Record<string, AllowedLanguage> = {};
        const initialCode: Record<string, string> = {};
        const initialFlags = new Set<string>();
        const defaultLang = normalizeLanguageCode(
          sess.configuration.allowed_languages[0] ?? 'typescript'
        );

        for (const q of sess.coding_questions) {
          const serverDraft = sess.saved_drafts.find((d) => d.question_id === q.question_id);
          const chosenLang = serverDraft?.language ?? defaultLang;
          initialLangs[q.question_id] = chosenLang;
          if (serverDraft?.marked_for_review) {
            initialFlags.add(q.question_id);
          }

          for (const variant of q.variants) {
            const key = `${q.question_id}:${variant.language}`;
            const localCode = loadLocalDraft(sess.session_id, q.question_id, variant.language);
            if (serverDraft && serverDraft.language === variant.language) {
              initialCode[key] = localCode ?? serverDraft.source_code;
            } else {
              initialCode[key] = localCode ?? variant.starter_code;
            }
          }
        }

        const initialSubs: Record<string, CandidateSubmissionSummaryDTO> = {};
        for (const sub of sess.saved_submissions) {
          if (!initialSubs[sub.question_id]) {
            initialSubs[sub.question_id] = sub;
          }
        }

        // Initialize psychometric state (server + queued offline items)
        const initialPsych: Record<string, string> = {};
        for (const r of sess.saved_psychometric_responses) {
          initialPsych[r.item_code] = r.response_value;
        }
        const queued = getQueuedPsychResponses(sess.session_id);
        for (const q of queued) {
          initialPsych[q.item_code] = q.response_value;
        }
        if (queued.length > 0) {
          void candidateApi
            .savePsychometricResponses(jwt, { responses: queued })
            .then(() => clearQueuedPsychResponses(sess.session_id))
            .catch(() => setPsychSaveStatus('queued'));
        }

        setLangByQuestion(initialLangs);
        setCodeMap(initialCode);
        setFlaggedQuestionIds(initialFlags);
        setSubmissionsByQuestion(initialSubs);
        setPsychResponses(initialPsych);
        setSessionData(sess);

        if (sess.assessment_type === 'PSYCHOMETRIC' || sess.coding_questions.length === 0) {
          setActiveSection('PSYCHOMETRIC');
        } else {
          setActiveSection('CODING');
        }
      })
      .catch((err) => {
        if (!mounted) return;
        if (err instanceof ApiClientError && err.code === 'INVITE_ALREADY_SUBMITTED') {
          router.replace(`/assess/${encodeURIComponent(inviteToken)}/complete`);
          return;
        }
        if (err instanceof ApiClientError && err.code === 'CONSENT_REQUIRED') {
          router.replace(`/assess/${encodeURIComponent(inviteToken)}/onboarding`);
          return;
        }
        setLoadError((err as Error).message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
      proctor.dispose();
    };
  }, [inviteToken, router]);

  // Final submission & clean teardown
  const executeFinalSubmit = useCallback(
    async (reason: 'CANDIDATE_SUBMIT' | 'TIMER_EXPIRED', confirmIncomplete: boolean) => {
      const jwt = getCandidateToken(inviteToken);
      if (!jwt || !sessionData) return;
      setSubmittingExam(true);
      try {
        // Flush any queued psychometric responses first
        const queued = getQueuedPsychResponses(sessionData.session_id);
        if (queued.length > 0) {
          await candidateApi
            .savePsychometricResponses(jwt, { responses: queued })
            .then(() => clearQueuedPsychResponses(sessionData.session_id))
            .catch(() => undefined);
        }

        await proctoringRef.current?.flush();
        if (speechQueueRef.current.length > 0) {
          const pendingSpeech = [...speechQueueRef.current];
          speechQueueRef.current = [];
          await candidateApi.saveThinkAloudTranscript(jwt, pendingSpeech).catch(() => undefined);
        }
        await stopSessionRecording();
        const receipt = await candidateApi.submitAssessment(
          jwt,
          sessionData.session_id,
          reason,
          confirmIncomplete
        );
        saveCompletionReceipt(inviteToken, receipt);
        clearCandidateToken(inviteToken);
        purgeSessionLocalData(sessionData.session_id);
        stopAllMedia();
        router.replace(`/assess/${encodeURIComponent(inviteToken)}/complete`);
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'INVITE_ALREADY_SUBMITTED') {
          clearCandidateToken(inviteToken);
          purgeSessionLocalData(sessionData.session_id);
          stopAllMedia();
          router.replace(`/assess/${encodeURIComponent(inviteToken)}/complete`);
          return;
        }
        setLoadError((err as Error).message);
        setSubmittingExam(false);
      }
    },
    [inviteToken, router, sessionData, stopAllMedia, stopSessionRecording]
  );

  // Sync activeQuestionIdRef cleanly for think-aloud attribution
  useEffect(() => {
    activeQuestionIdRef.current = sessionData?.coding_questions[activeQuestionIdx]?.question_id ?? null;
  }, [sessionData, activeQuestionIdx]);

  // Enforce Fullscreen + Start continuous Screen/Cam/Mic recording + Think-Aloud speech capture
  useEffect(() => {
    if (!sessionData) return;
    const jwt = getCandidateToken(inviteToken);

    // Enforce full-screen ONLY once media readiness is settled and not prompting for screen share
    const checkFullscreen = () => {
      if (typeof document === 'undefined') return;
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
    };
    checkFullscreen();

    if (jwt && (screenShareActive || cameraActive || micActive)) {
      startSessionRecording(jwt);
    }

    // Continuous Think-Aloud Speech Recognition during coding
    let recognition: any = null;
    let stopped = false;
    const SpeechRecCtor =
      typeof window !== 'undefined'
        ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
        : null;

    if (
      SpeechRecCtor &&
      micActive &&
      (sessionData.assessment_type === 'CODING' || sessionData.assessment_type === 'COMBINED')
    ) {
      try {
        recognition = new SpeechRecCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.onstart = () => setThinkAloudActive(true);
        recognition.onresult = (event: any) => {
          setLastSpokenAt(Date.now());
          setSilencePrompt(false);
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            const text = String(res[0]?.transcript ?? '').trim();
            if (!text) continue;
            if (res.isFinal) {
              const now = Date.now();
              const dur = Math.max(1, Math.round((now - speechSegmentStartRef.current) / 1000));
              speechSegmentStartRef.current = now;
              speechQueueRef.current.push({
                question_id: activeQuestionIdRef.current,
                text,
                duration_seconds: Math.min(300, dur),
                recorded_at: new Date().toISOString(),
              });
              setLiveTranscript(text);
            } else {
              interim = text;
            }
          }
          if (interim) setLiveTranscript(interim);
        };
        recognition.onerror = () => undefined;
        recognition.onend = () => {
          if (!stopped) {
            try {
              recognition.start();
            } catch {
              setThinkAloudActive(false);
            }
          } else {
            setThinkAloudActive(false);
          }
        };
        recognition.start();
      } catch {
        setThinkAloudActive(false);
      }
    }

    const flushTimer = setInterval(() => {
      if (jwt && speechQueueRef.current.length > 0) {
        const batch = speechQueueRef.current.splice(0, 50);
        void candidateApi.saveThinkAloudTranscript(jwt, batch).catch(() => {
          speechQueueRef.current.unshift(...batch);
        });
      }
      if (Date.now() - lastSpokenAt > 45_000 && activeSection === 'CODING') {
        setSilencePrompt(true);
      }
    }, 10_000);

    return () => {
      stopped = true;
      clearInterval(flushTimer);
      try {
        recognition?.stop?.();
      } catch {
        // ignore
      }
    };
  }, [
    sessionData,
    inviteToken,
    screenShareActive,
    cameraActive,
    micActive,
    startSessionRecording,
    activeSection,
    lastSpokenAt,
  ]);

  // Drift-free server-synced countdown & 30s clock re-sync
  useEffect(() => {
    if (!sessionData?.coding_deadline_at) {
      setRemainingSeconds(null);
      return;
    }

    const deadlineMs = Date.parse(sessionData.coding_deadline_at);

    const updateTimer = () => {
      const serverNow = Date.now() + serverClockOffsetMs;
      const secs = Math.max(0, Math.floor((deadlineMs - serverNow) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0) {
        setDeadlineExpired(true);
        if (
          sessionData.configuration.auto_submit_on_expiry &&
          !autoSubmitFiredRef.current
        ) {
          autoSubmitFiredRef.current = true;
          void executeFinalSubmit('TIMER_EXPIRED', true);
        }
      }
    };

    updateTimer();
    const tick = setInterval(updateTimer, 1000);

    const syncClock = async () => {
      const jwt = getCandidateToken(inviteToken);
      if (!jwt) return;
      try {
        const state = await candidateApi.getSessionState(jwt);
        setServerClockOffsetMs(Date.parse(state.server_time) - Date.now());
        setIsOffline(false);
      } catch {
        setIsOffline(true);
      }
    };

    const syncInterval = setInterval(() => void syncClock(), 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(syncInterval);
    };
  }, [sessionData, serverClockOffsetMs, inviteToken, executeFinalSubmit]);

  // Proctoring telemetry & Online/Offline recovery handlers
  useEffect(() => {
    if (!sessionData) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (sessionData.configuration.enable_tab_monitoring) {
          proctoringRef.current?.record('TAB_SWITCH', 'LOW', {
            section: activeSection,
          });
        }
      } else {
        // Re-sync clock on tab return
        const jwt = getCandidateToken(inviteToken);
        if (jwt) {
          void candidateApi
            .getSessionState(jwt)
            .then((s) => setServerClockOffsetMs(Date.parse(s.server_time) - Date.now()))
            .catch(() => undefined);
        }
      }
    };

    const handleBlur = () => {
      if (sessionData.configuration.enable_tab_monitoring) {
        proctoringRef.current?.record('WINDOW_BLUR', 'INFO', {
          section: activeSection,
        });
      }
    };

    const handleFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && sessionData.configuration.enable_tab_monitoring) {
        proctoringRef.current?.record('FULLSCREEN_EXIT', 'LOW', {});
      }
    };

    const handleOffline = () => {
      setIsOffline(true);
      proctoringRef.current?.record('NETWORK_DISCONNECTED', 'INFO', {});
    };

    const handleOnline = async () => {
      setIsOffline(false);
      const jwt = getCandidateToken(inviteToken);
      if (!jwt) return;
      const queued = getQueuedPsychResponses(sessionData.session_id);
      if (queued.length > 0) {
        try {
          await candidateApi.savePsychometricResponses(jwt, { responses: queued });
          clearQueuedPsychResponses(sessionData.session_id);
          setPsychSaveStatus('saved');
        } catch {
          setPsychSaveStatus('queued');
        }
      }
      void proctoringRef.current?.flush();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    const unsubScreen = onScreenShareEnded(() => {
      proctoringRef.current?.record('SCREEN_SHARE_ENDED', 'MEDIUM', {});
      if (sessionData.configuration.enable_screen_share) {
        setScreenShareModalOpen(true);
      }
    });

    const unsubCamera = onCameraEnded(() => {
      proctoringRef.current?.record('CAMERA_LOST', 'MEDIUM', {});
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      unsubScreen();
      unsubCamera();
    };
  }, [sessionData, activeSection, inviteToken, onScreenShareEnded, onCameraEnded]);

  const activeQuestion = sessionData?.coding_questions[activeQuestionIdx] ?? null;
  const activeLanguage: AllowedLanguage = activeQuestion
    ? (langByQuestion[activeQuestion.question_id] ??
        normalizeLanguageCode(sessionData?.configuration.allowed_languages[0] ?? 'typescript'))
    : 'typescript';
  const activeCodeKey = activeQuestion ? `${activeQuestion.question_id}:${activeLanguage}` : '';
  const activeCode = activeCodeKey ? (codeMap[activeCodeKey] ?? '') : '';

  const persistDraftToServer = useCallback(
    async (
      questionId: string,
      language: AllowedLanguage,
      sourceCode: string,
      markedForReview?: boolean
    ) => {
      const jwt = getCandidateToken(inviteToken);
      if (!jwt) return;
      setAutosaveLabel('Saving…');
      try {
        await candidateApi.saveCodingDraft(jwt, {
          question_id: questionId,
          language,
          source_code: sourceCode,
          marked_for_review: markedForReview,
        });
        setIsOffline(false);
        setAutosaveLabel(`Saved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      } catch {
        setIsOffline(true);
        setAutosaveLabel('Saved locally (retrying…)');
      }
    },
    [inviteToken]
  );

  const handleCodeChange = (nextCode: string) => {
    if (!sessionData || !activeQuestion) return;
    const key = `${activeQuestion.question_id}:${activeLanguage}`;
    setCodeMap((prev) => ({ ...prev, [key]: nextCode }));
    saveLocalDraft(sessionData.session_id, activeQuestion.question_id, activeLanguage, nextCode);
    setAutosaveLabel('Unsaved edits…');

    if (draftDebounceRef.current) {
      clearTimeout(draftDebounceRef.current);
    }
    const qId = activeQuestion.question_id;
    const lang = activeLanguage;
    const flagged = flaggedQuestionIds.has(qId);
    draftDebounceRef.current = setTimeout(() => {
      void persistDraftToServer(qId, lang, nextCode, flagged);
    }, 5000);
  };

  const handleLanguageChange = (nextLang: AllowedLanguage) => {
    if (!activeQuestion) return;
    const qId = activeQuestion.question_id;
    setLangByQuestion((prev) => ({ ...prev, [qId]: nextLang }));
    const key = `${qId}:${nextLang}`;
    if (codeMap[key] === undefined) {
      const variant = activeQuestion.variants.find((v) => v.language === nextLang);
      setCodeMap((prev) => ({ ...prev, [key]: variant?.starter_code ?? '' }));
    }
  };

  const handleResetCode = () => {
    if (!sessionData || !activeQuestion) return;
    const variant = activeQuestion.variants.find((v) => v.language === activeLanguage);
    const starter = variant?.starter_code ?? '';
    const key = `${activeQuestion.question_id}:${activeLanguage}`;
    setCodeMap((prev) => ({ ...prev, [key]: starter }));
    saveLocalDraft(sessionData.session_id, activeQuestion.question_id, activeLanguage, starter);
    void persistDraftToServer(
      activeQuestion.question_id,
      activeLanguage,
      starter,
      flaggedQuestionIds.has(activeQuestion.question_id)
    );
  };

  const handleSelectQuestion = (nextIdx: number) => {
    if (activeQuestion && sessionData) {
      void persistDraftToServer(
        activeQuestion.question_id,
        activeLanguage,
        activeCode,
        flaggedQuestionIds.has(activeQuestion.question_id)
      );
    }
    setActiveQuestionIdx(nextIdx);
  };

  const handleToggleFlag = () => {
    if (!activeQuestion) return;
    const qId = activeQuestion.question_id;
    const next = new Set(flaggedQuestionIds);
    const nowFlagged = !next.has(qId);
    if (nowFlagged) next.add(qId);
    else next.delete(qId);
    setFlaggedQuestionIds(next);
    void persistDraftToServer(qId, activeLanguage, activeCode, nowFlagged);
  };

  const handleRunSample = async () => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt || !activeQuestion) return null;
    setRunningSample(true);
    try {
      await persistDraftToServer(
        activeQuestion.question_id,
        activeLanguage,
        activeCode,
        flaggedQuestionIds.has(activeQuestion.question_id)
      );
      return await candidateApi.runSampleTests(jwt, {
        question_id: activeQuestion.question_id,
        language: activeLanguage,
        source_code: activeCode,
      });
    } finally {
      setRunningSample(false);
    }
  };

  const handleSubmitCode = async () => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt || !activeQuestion) return;
    setSubmittingCode(true);
    setSubmissionTimeoutWarning(false);

    try {
      const queued = await candidateApi.submitCodingSolution(jwt, {
        question_id: activeQuestion.question_id,
        language: activeLanguage,
        source_code: activeCode,
      });

      const startedPoll = Date.now();
      let delayMs = 1500;
      while (Date.now() - startedPoll < 30_000) {
        const sub = await candidateApi.getCodingSubmission(jwt, queued.submission_id);
        setSubmissionsByQuestion((prev) => ({
          ...prev,
          [activeQuestion.question_id]: sub,
        }));
        if (sub.status === 'COMPLETED' || sub.status === 'SYSTEM_ERROR') {
          return;
        }
        await new Promise((r) => setTimeout(r, delayMs));
        if (Date.now() - startedPoll > 10_000) {
          delayMs = 3000;
        }
      }
      setSubmissionTimeoutWarning(true);
    } finally {
      setSubmittingCode(false);
    }
  };

  const handlePsychSelect = async (
    item: PsychometricItemDTO,
    value: string,
    latencyMs: number
  ) => {
    if (!sessionData) return;
    setPsychResponses((prev) => ({ ...prev, [item.item_code]: value }));
    setPsychSaveStatus('saving');

    const jwt = getCandidateToken(inviteToken);
    const payloadItem = {
      item_code: item.item_code,
      dimension_code: item.dimension_code,
      response_value: value,
      latency_ms: latencyMs,
    };

    if (!jwt) return;
    try {
      await candidateApi.savePsychometricResponses(jwt, { responses: [payloadItem] });
      setPsychSaveStatus('saved');
      setIsOffline(false);
    } catch {
      enqueuePsychResponse(sessionData.session_id, payloadItem);
      setPsychSaveStatus('queued');
      setIsOffline(true);
    }
  };

  const submittedQuestionIds = useMemo(() => {
    return new Set(Object.keys(submissionsByQuestion));
  }, [submissionsByQuestion]);

  const draftQuestionIds = useMemo(() => {
    const set = new Set<string>();
    if (!sessionData) return set;
    for (const q of sessionData.coding_questions) {
      const lang = langByQuestion[q.question_id] ?? 'typescript';
      const current = codeMap[`${q.question_id}:${lang}`];
      const starter = q.variants.find((v) => v.language === lang)?.starter_code;
      if (current && starter && current.trim() !== starter.trim()) {
        set.add(q.question_id);
      }
    }
    return set;
  }, [sessionData, langByQuestion, codeMap]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="text-sm font-medium text-[#475569]">
          Restoring your assessment workspace…
        </div>
      </div>
    );
  }

  if (loadError || !sessionData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md rounded-[12px] border border-[#FECACA] bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-bold text-[#DC2626]">Session Unavailable</h1>
          <p className="mt-2 text-sm text-[#475569]">
            {loadError ?? 'Unable to load assessment session.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <CandidateHeader
        campaignTitle={campaignTitle}
        assessmentType={sessionData.assessment_type}
        activeSection={activeSection}
        onSelectSection={(sec) => setActiveSection(sec)}
        codingQuestions={sessionData.coding_questions}
        activeQuestionIndex={activeQuestionIdx}
        onSelectQuestion={handleSelectQuestion}
        submittedQuestionIds={submittedQuestionIds}
        flaggedQuestionIds={flaggedQuestionIds}
        psychAnsweredCount={Object.keys(psychResponses).length}
        psychTotalCount={sessionData.psychometric_items.length}
        remainingSeconds={remainingSeconds}
        isOffline={isOffline}
        autosaveLabel={autosaveLabel}
        screenShareEnabled={sessionData.configuration.enable_screen_share}
        screenShareActive={screenShareActive}
        cameraEnabled={sessionData.configuration.enable_camera_proctoring}
        cameraActive={cameraActive}
        recordingActive={recordingActive}
        thinkAloudActive={thinkAloudActive}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenOverview={() => setOverviewOpen(true)}
      />

      {!isFullscreen && !submittingExam && !screenShareModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1020]/90 backdrop-blur-md p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-[14px] border border-[#E2E8F0] bg-white p-6 text-center shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-[#0F172A]">Full-Screen Mode Required</h2>
            <p className="text-sm text-[#475569]">
              To prevent split-screen assistance and preserve assessment integrity, please keep your browser in full-screen mode for the entire examination.
            </p>
            <button
              type="button"
              onClick={() => {
                void document.documentElement
                  .requestFullscreen?.()
                  .then(() => setIsFullscreen(true))
                  .catch(() => undefined);
              }}
              className="sb-btn sb-btn--primary sb-btn--lg w-full"
            >
              Enable Full-Screen to Continue
            </button>
          </div>
        </div>
      )}

      {isOffline && (
        <div
          role="status"
          className="bg-[#FFFBEB] border-b border-[#FDE68A] px-4 py-2 text-center text-xs font-medium text-[#92400E]"
        >
          Connection lost — edits are saved locally and will sync automatically when you reconnect.
        </div>
      )}

      {activeSection === 'CODING' && activeQuestion ? (
        <CodingWorkspace
          question={activeQuestion}
          questionNumber={activeQuestionIdx + 1}
          allowedLanguages={sessionData.configuration.allowed_languages}
          selectedLanguage={activeLanguage}
          onChangeLanguage={handleLanguageChange}
          code={activeCode}
          onChangeCode={handleCodeChange}
          onResetCode={handleResetCode}
          isFlagged={flaggedQuestionIds.has(activeQuestion.question_id)}
          allowFlagging={sessionData.configuration.allow_question_flagging}
          onToggleFlag={handleToggleFlag}
          onRunSample={handleRunSample}
          onSubmitCode={handleSubmitCode}
          runningSample={runningSample}
          submittingCode={submittingCode}
          submissionSummary={submissionsByQuestion[activeQuestion.question_id] ?? null}
          submissionTimeoutWarning={submissionTimeoutWarning}
          onPasteBurst={(charCount) => {
            proctoringRef.current?.record('PASTE_BURST', 'MEDIUM', {
              question_id: activeQuestion.question_id,
              chars: charCount,
            });
          }}
          onBlockedClipboard={(action) => {
            proctoringRef.current?.record('CLIPBOARD_ATTEMPT', 'LOW', {
              question_id: activeQuestion.question_id,
              action,
            });
          }}
          thinkAloudBar={
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-1.5 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    thinkAloudActive || micActive ? 'bg-[#10B981] animate-pulse' : 'bg-[#D97706]'
                  }`}
                />
                <span className="font-semibold text-[#0F172A] whitespace-nowrap">
                  Live Think-Aloud Reasoning:
                </span>
                <span className="truncate text-[#475569]">
                  {liveTranscript
                    ? `“${liveTranscript}”`
                    : 'Please think out loud — explain your algorithm, complexity & edge cases while coding.'}
                </span>
              </div>
              {silencePrompt && (
                <span className="shrink-0 rounded bg-[#FFFBEB] px-2 py-0.5 font-semibold text-[#B45309]">
                  Reminder: explain your thought process aloud
                </span>
              )}
            </div>
          }
          deadlineExpired={deadlineExpired}
        />
      ) : (
        <PsychometricWorkspace
          items={sessionData.psychometric_items}
          responses={psychResponses}
          onSelectResponse={(item, val, lat) => void handlePsychSelect(item, val, lat)}
          softMinutes={sessionData.configuration.psychometric_soft_minutes}
          saveStatus={psychSaveStatus}
          onFinishClick={() => setOverviewOpen(true)}
        />
      )}

      <ExamOverviewModal
        open={overviewOpen}
        onClose={() => setOverviewOpen(false)}
        onConfirmSubmit={(confirmIncomplete) =>
          void executeFinalSubmit('CANDIDATE_SUBMIT', confirmIncomplete)
        }
        submitting={submittingExam}
        assessmentType={sessionData.assessment_type}
        codingQuestions={sessionData.coding_questions}
        submittedQuestionIds={submittedQuestionIds}
        draftQuestionIds={draftQuestionIds}
        flaggedQuestionIds={flaggedQuestionIds}
        psychAnsweredCount={Object.keys(psychResponses).length}
        psychTotalCount={sessionData.psychometric_items.length}
        onNavigateCoding={(idx) => {
          setActiveSection('CODING');
          handleSelectQuestion(idx);
        }}
        onNavigatePsychometric={() => setActiveSection('PSYCHOMETRIC')}
      />

      <HelpRulesModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        configuration={sessionData.configuration}
        supportEmail={supportEmail}
      />

      <ScreenShareInterruptedModal
        open={screenShareModalOpen}
        onReshare={() => {
          void acquireScreenShare().then((res) => {
            if (res.status === 'PASSED') {
              setScreenShareModalOpen(false);
              void document.documentElement
                .requestFullscreen?.()
                .then(() => setIsFullscreen(true))
                .catch(() => undefined);
            }
          });
        }}
        onDismissWarning={() => setScreenShareModalOpen(false)}
      />
    </div>
  );
}
