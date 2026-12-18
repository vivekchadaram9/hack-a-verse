'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { CandidateInvitationSummaryDTO } from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Laptop,
  Mic,
  Monitor,
  RefreshCw,
  Wifi,
  XCircle,
} from 'lucide-react';
import { CandidateShell } from '@/components/CandidateShell';
import { ApiClientError, candidateApi, getCandidateToken } from '@/lib/api';
import {
  BrowserCompatibilityResult,
  checkBrowserCompatibility,
  getDeviceInfo,
  NetworkProbeResult,
  runNetworkProbes,
} from '@/lib/deviceCheck';
import { useMediaContext } from '@/lib/MediaContext';

export default function SystemReadinessPage() {
  const params = useParams<{ inviteToken: string }>();
  const router = useRouter();
  const inviteToken = decodeURIComponent(params.inviteToken);

  const {
    cameraStream,
    screenShareActive,
    acquireCameraMic,
    acquireScreenShare,
  } = useMediaContext();

  const [invite, setInvite] = useState<CandidateInvitationSummaryDTO | null>(null);
  const [browserCheck, setBrowserCheck] = useState<BrowserCompatibilityResult | null>(null);
  const [networkCheck, setNetworkCheck] = useState<NetworkProbeResult | null>(null);
  const [checkingNetwork, setCheckingNetwork] = useState(false);

  const [cameraStatus, setCameraStatus] = useState<'PENDING' | 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED'>('PENDING');
  const [micStatus, setMicStatus] = useState<'PENDING' | 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED'>('PENDING');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  const [screenStatus, setScreenStatus] = useState<'PENDING' | 'PASSED' | 'DENIED' | 'UNAVAILABLE' | 'NOT_REQUIRED'>('PENDING');
  const [screenError, setScreenError] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const runBrowserAndNetwork = useCallback(
    async (inv: CandidateInvitationSummaryDTO) => {
      setBrowserCheck(checkBrowserCompatibility(inv.assessment_type));
      setCheckingNetwork(true);
      const net = await runNetworkProbes();
      setNetworkCheck(net);
      setCheckingNetwork(false);
    },
    []
  );

  useEffect(() => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt) {
      router.replace(`/assess/${encodeURIComponent(inviteToken)}/verify`);
      return;
    }

    const consentRaw =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem(`sb_consent_${inviteToken}`)
        : null;
    if (!consentRaw) {
      router.replace(`/assess/${encodeURIComponent(inviteToken)}/onboarding`);
      return;
    }

    candidateApi
      .getInvitation(inviteToken)
      .then((inv) => {
        setInvite(inv);
        const isCodingAssessment = inv.assessment_type !== 'PSYCHOMETRIC';
        const needCam = isCodingAssessment || inv.configuration.enable_camera_proctoring;
        const needMic = isCodingAssessment || inv.configuration.enable_mic_check;
        const needScreen = isCodingAssessment || inv.configuration.enable_screen_share;

        if (!needCam) setCameraStatus('NOT_REQUIRED');
        if (!needMic) setMicStatus('NOT_REQUIRED');
        if (!needScreen) {
          setScreenStatus('NOT_REQUIRED');
        } else if (screenShareActive) {
          setScreenStatus('PASSED');
        }
        void runBrowserAndNetwork(inv);
      })
      .catch(() => {
        router.replace(`/assess/${encodeURIComponent(inviteToken)}`);
      });
  }, [inviteToken, router, runBrowserAndNetwork, screenShareActive]);

  // Attach camera preview & live Web Audio RMS meter when stream is acquired
  useEffect(() => {
    if (!cameraStream) return;
    if (videoRef.current) {
      videoRef.current.srcObject = cameraStream;
    }

    const audioTracks = cameraStream.getAudioTracks();
    if (audioTracks.length === 0 || typeof AudioContext === 'undefined') {
      return;
    }

    let rafId = 0;
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(cameraStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const normalized = (data[i] - 128) / 128;
        sum += normalized * normalized;
      }
      const rms = Math.sqrt(sum / data.length);
      setMicLevel(Math.min(100, Math.round(rms * 300)));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      void ctx.close().catch(() => undefined);
    };
  }, [cameraStream]);

  const handleRequestCameraMic = async () => {
    if (!invite) return;
    setMediaError(null);
    const isCodingAssessment = invite.assessment_type !== 'PSYCHOMETRIC';
    const res = await acquireCameraMic({
      requireCamera: isCodingAssessment || invite.configuration.enable_camera_proctoring,
      requireMic: isCodingAssessment || invite.configuration.enable_mic_check,
    });
    setCameraStatus(res.cameraStatus);
    setMicStatus(res.micStatus);
    if (res.errorMessage) {
      setMediaError(res.errorMessage);
    }
  };

  const handleRequestScreenShare = async () => {
    setScreenError(null);
    const res = await acquireScreenShare();
    setScreenStatus(res.status);
    if (res.errorMessage) {
      setScreenError(res.errorMessage);
    }
  };

  if (!invite) {
    return (
      <CandidateShell stepLabel="Loading System Checks">
        <div className="h-72 rounded-[12px] border border-[#E2E8F0] bg-white animate-pulse" />
      </CandidateShell>
    );
  }

  const cfg = invite.configuration;
  const isCodingAssessment = invite.assessment_type !== 'PSYCHOMETRIC';
  const requireCamera = isCodingAssessment || cfg.enable_camera_proctoring;
  const requireMic = isCodingAssessment || cfg.enable_mic_check;
  const requireScreen = isCodingAssessment || cfg.enable_screen_share;

  const browserOk = Boolean(browserCheck?.supported);
  const networkOk = networkCheck !== null && networkCheck.status !== 'FAILED';
  const cameraOk = !requireCamera || cameraStatus === 'PASSED';
  const micOk = !requireMic || micStatus === 'PASSED';
  const screenOk = !requireScreen || screenStatus === 'PASSED' || screenShareActive;

  const mandatoryReady = browserOk && networkOk && cameraOk && micOk && screenOk;

  const handleStartAssessment = async () => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt) {
      router.replace(`/assess/${encodeURIComponent(inviteToken)}/verify`);
      return;
    }

    setSubmitError(null);
    setStarting(true);
    try {
      const consentRaw = window.sessionStorage.getItem(`sb_consent_${inviteToken}`);
      const consentScopes = consentRaw
        ? JSON.parse(consentRaw)
        : {
            data_processing: true,
            proctoring_monitoring: true,
            psychometric_disclosure: invite.assessment_type !== 'CODING',
          };

      await candidateApi.submitReadiness(jwt, {
        consent_accepted: true,
        consent_scopes: consentScopes,
        device_info: getDeviceInfo(),
        readiness_checks: {
          browser_supported: Boolean(browserCheck?.supported),
          viewport_ok: Boolean(browserCheck?.viewportOk),
          javascript_enabled: true,
          storage_available: Boolean(browserCheck?.storageAvailable),
          camera_status:
            cameraStatus === 'PENDING'
              ? requireCamera
                ? 'UNAVAILABLE'
                : 'NOT_REQUIRED'
              : cameraStatus,
          mic_status:
            micStatus === 'PENDING'
              ? requireMic
                ? 'UNAVAILABLE'
                : 'NOT_REQUIRED'
              : micStatus,
          screen_share_status:
            screenStatus === 'PENDING'
              ? requireScreen
                ? 'UNAVAILABLE'
                : 'NOT_REQUIRED'
              : screenStatus,
          network_status: networkCheck?.status ?? 'FAILED',
          latency_ms: networkCheck?.latencyMs ?? 0,
          websocket_supported: networkCheck?.websocketSupported ?? true,
        },
      });

      await candidateApi.startSession(jwt);
      if (typeof document !== 'undefined' && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
      router.push(`/assess/${encodeURIComponent(inviteToken)}/exam`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to start assessment session. Please retry.');
      }
      setStarting(false);
    }
  };

  return (
    <CandidateShell
      stepLabel="Step 4 of 4 · System Readiness"
      maxWidthClass="max-w-[740px]"
      supportEmail={invite.support_email}
    >
      <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">System Readiness Checks</h1>
          <p className="mt-1 text-sm text-[#475569]">
            All mandatory checks below must pass before your assessment timer begins.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]"
          >
            {submitError}
          </div>
        )}

        <div className="space-y-3">
          {/* 1. Browser Compatibility */}
          <div className="rounded-[10px] border border-[#E2E8F0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Laptop className="h-5 w-5 text-[#1E296B] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">
                    Browser &amp; Screen Size
                  </span>
                  {browserCheck ? (
                    browserCheck.supported ? (
                      <StatusPill tone="success">Passed</StatusPill>
                    ) : (
                      <StatusPill tone="danger">Action Required</StatusPill>
                    )
                  ) : (
                    <StatusPill tone="info">Checking…</StatusPill>
                  )}
                </div>
                {browserCheck && (
                  <p className="mt-1 text-xs text-[#475569] sb-tabular">
                    {browserCheck.browserName} {browserCheck.browserVersion} on {browserCheck.osName} ·
                    Viewport {browserCheck.viewportWidth}×{browserCheck.viewportHeight}px
                  </p>
                )}
                {browserCheck && browserCheck.issues.length > 0 && (
                  <p className="mt-1 text-xs text-[#DC2626]">{browserCheck.issues.join(' ')}</p>
                )}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setBrowserCheck(checkBrowserCompatibility(invite.assessment_type))}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Re-check
            </Button>
          </div>

          {/* 2. Network Readiness */}
          <div className="rounded-[10px] border border-[#E2E8F0] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Wifi className="h-5 w-5 text-[#1E296B] mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">Network Connectivity</span>
                  {checkingNetwork || !networkCheck ? (
                    <StatusPill tone="info">Probing…</StatusPill>
                  ) : networkCheck.status === 'OPTIMAL' ? (
                    <StatusPill tone="success">Optimal</StatusPill>
                  ) : networkCheck.status === 'FAIR' ? (
                    <StatusPill tone="success">Fair</StatusPill>
                  ) : networkCheck.status === 'UNSTABLE' ? (
                    <StatusPill tone="warning">Unstable (Allowed)</StatusPill>
                  ) : (
                    <StatusPill tone="danger">Offline</StatusPill>
                  )}
                </div>
                {networkCheck && (
                  <p className="mt-1 text-xs text-[#475569] sb-tabular">
                    {networkCheck.message} · Upload:{' '}
                    {networkCheck.uploadOk ? 'OK' : 'Limited'} · WebSocket:{' '}
                    {networkCheck.websocketSupported ? 'Supported' : 'Unavailable'}
                  </p>
                )}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={checkingNetwork}
              onClick={() => void runBrowserAndNetwork(invite)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Re-test
            </Button>
          </div>

          {/* 3. Screen Sharing (Mandatory for Coding/Combined) */}
          {requireScreen && (
            <div className="rounded-[10px] border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Monitor className="h-5 w-5 text-[#1E296B] mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        Screen Sharing Permission
                      </span>
                      {screenStatus === 'PASSED' || screenShareActive ? (
                        <StatusPill tone="success">Active</StatusPill>
                      ) : screenStatus === 'DENIED' ? (
                        <StatusPill tone="danger">Permission Denied</StatusPill>
                      ) : (
                        <StatusPill tone="warning">Permission Required</StatusPill>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#475569]">
                      This assessment requires sharing your screen via standard browser permission.
                      Browser sharing is explicit and you will be notified if sharing stops.
                    </p>
                    {screenError && <p className="mt-1 text-xs text-[#DC2626]">{screenError}</p>}
                  </div>
                </div>
                <Button
                  variant={screenOk ? 'secondary' : 'accent'}
                  size="sm"
                  onClick={() => void handleRequestScreenShare()}
                >
                  {screenOk ? 'Screen Shared' : 'Share Screen'}
                </Button>
              </div>
            </div>
          )}

          {/* 4. Camera & Microphone (Mandatory for Coding/Combined) */}
          {(requireCamera || requireMic) && (
            <div className="rounded-[10px] border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Camera className="h-5 w-5 text-[#1E296B] mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        Camera &amp; Microphone Check
                      </span>
                      {cameraOk && micOk ? (
                        <StatusPill tone="success">Verified</StatusPill>
                      ) : cameraStatus === 'DENIED' || micStatus === 'DENIED' ? (
                        <StatusPill tone="danger">Permission Denied</StatusPill>
                      ) : (
                        <StatusPill tone="warning">Permission Required</StatusPill>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#475569]">
                      Explicit browser permission is required to record your{' '}
                      {[
                        requireCamera && 'camera video',
                        requireMic && 'microphone & think-aloud speech',
                      ]
                        .filter(Boolean)
                        .join(' and ')}
                      .
                    </p>
                    {mediaError && <p className="mt-1 text-xs text-[#DC2626]">{mediaError}</p>}
                  </div>
                </div>
                <Button
                  variant={cameraOk && micOk ? 'secondary' : 'accent'}
                  size="sm"
                  onClick={() => void handleRequestCameraMic()}
                >
                  {cameraOk && micOk ? 'Devices Ready' : 'Enable Devices'}
                </Button>
              </div>

              {cameraStream && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0]">
                  {requireCamera && (
                    <div>
                      <p className="text-xs font-medium text-[#475569] mb-1.5">Camera Preview</p>
                      <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="h-32 w-full rounded-[8px] bg-[#0B1020] object-cover"
                      />
                    </div>
                  )}
                  {requireMic && (
                    <div className="flex flex-col justify-center">
                      <div className="flex items-center justify-between text-xs text-[#475569] mb-1.5">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Mic className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                          Microphone Level
                        </span>
                        <span className="font-mono sb-tabular">{micLevel}%</span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-[#F1F5F9] border border-[#E2E8F0]">
                        <div
                          className="h-full bg-[#10B981] transition-all duration-100"
                          style={{ width: `${micLevel}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#64748B]">
                        Speak normally to confirm microphone input is active.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Final Checklist Summary & Start CTA */}
        <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm">
            {mandatoryReady ? (
              <>
                <CheckCircle2 className="h-5 w-5 text-[#10B981] shrink-0" aria-hidden="true" />
                <span className="font-medium text-[#0F172A]">
                  All mandatory checks passed. Ready to begin.
                </span>
              </>
            ) : (
              <>
                {!browserOk || !networkOk ? (
                  <XCircle className="h-5 w-5 text-[#DC2626] shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-[#D97706] shrink-0" aria-hidden="true" />
                )}
                <span className="text-[#475569]">
                  Complete all mandatory checks above to unlock Start Assessment.
                </span>
              </>
            )}
          </div>

          <Button
            variant="primary"
            size="lg"
            loading={starting}
            disabled={!mandatoryReady}
            onClick={() => void handleStartAssessment()}
          >
            Start Assessment
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </section>
    </CandidateShell>
  );
}
