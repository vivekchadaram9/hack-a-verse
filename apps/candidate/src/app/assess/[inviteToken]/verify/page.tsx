'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { CandidateInvitationSummaryDTO } from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import { ArrowLeft, KeyRound, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { CandidateShell } from '@/components/CandidateShell';
import { API_BASE_URL, ApiClientError, candidateApi, saveCandidateToken } from '@/lib/api';

export default function VerifyOtpPage() {
  const params = useParams<{ inviteToken: string }>();
  const router = useRouter();
  const inviteToken = decodeURIComponent(params.inviteToken);

  const [invite, setInvite] = useState<CandidateInvitationSummaryDTO | null>(null);
  const [confirmedEmail, setConfirmedEmail] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [lockSeconds, setLockSeconds] = useState(0);
  const [loadingRequest, setLoadingRequest] = useState(false);
  const [loadingVerify, setLoadingVerify] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [smtpWarning, setSmtpWarning] = useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const verifyInFlightRef = useRef(false);
  const verifiedSuccessRef = useRef(false);

  useEffect(() => {
    candidateApi
      .getInvitation(inviteToken)
      .then(setInvite)
      .catch(() => {
        router.replace(`/assess/${encodeURIComponent(inviteToken)}`);
      });
  }, [inviteToken, router]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const t = setInterval(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const t = setInterval(() => setLockSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockSeconds]);

  const fetchDevOtpHint = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/dev/outbox`);
      if (!res.ok) return;
      const json = await res.json();
      const first = json?.data?.messages?.find((m: any) => m.kind === 'OTP_EMAIL' && m.otp_preview);
      if (first?.otp_preview) {
        setDevOtpHint(first.otp_preview);
      }
    } catch {
      // Ignore outside dev mode
    }
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setSmtpWarning(null);
    setLoadingRequest(true);
    try {
      const res = await candidateApi.requestOtp(
        inviteToken,
        confirmedEmail.trim() ? confirmedEmail.trim() : undefined
      );
      setOtpRequested(true);
      setCooldownSeconds(res.resend_cooldown_seconds || 60);
      if (res.delivery_status === 'SMTP_FAILED' || (res.email_error && !res.email_delivered)) {
        setSmtpWarning(
          `Email delivery failed (${res.email_error || 'SMTP authentication error'}). Ask your recruiter to configure valid SMTP credentials.`
        );
      }
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
      void fetchDevOtpHint();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        const retry = Number(err.details?.[0]?.retry_after_seconds ?? 0);
        if (err.code === 'RATE_LIMITED' && retry > 0) {
          setCooldownSeconds(retry);
        }
      } else {
        setErrorMsg('Failed to send verification code.');
      }
    } finally {
      setLoadingRequest(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    if (verifyInFlightRef.current || verifiedSuccessRef.current) return;
    const code = codeOverride ?? otpDigits.join('');
    if (!/^[0-9]{6}$/.test(code)) {
      setErrorMsg('Please enter all 6 digits of your verification code.');
      return;
    }

    verifyInFlightRef.current = true;
    setErrorMsg(null);
    setLoadingVerify(true);
    try {
      const res = await candidateApi.verifyOtp(inviteToken, code);
      verifiedSuccessRef.current = true;
      saveCandidateToken(inviteToken, res.access_token);
      router.push(`/assess/${encodeURIComponent(inviteToken)}/onboarding`);
    } catch (err) {
      if (verifiedSuccessRef.current) return;
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.code === 'OTP_LOCKED') {
          const retry = Number(err.details?.[0]?.retry_after_seconds ?? 900);
          setLockSeconds(retry);
        }
      } else {
        setErrorMsg('Verification failed. Please try again.');
      }
    } finally {
      verifyInFlightRef.current = false;
      setLoadingVerify(false);
    }
  };

  const handleDigitChange = (idx: number, val: string) => {
    const clean = val.replace(/\D/g, '');
    if (clean.length > 1) {
      // Handle paste
      const next = [...otpDigits];
      for (let i = 0; i < 6; i += 1) {
        if (idx + i < 6 && clean[i]) {
          next[idx + i] = clean[i];
        }
      }
      setOtpDigits(next);
      const joined = next.join('');
      if (joined.length === 6) {
        void handleVerifyOtp(joined);
      } else {
        inputRefs.current[Math.min(5, idx + clean.length)]?.focus();
      }
      return;
    }

    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (clean && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  return (
    <CandidateShell
      stepLabel="Step 2 of 4 · Email Verification"
      maxWidthClass="max-w-[520px]"
      supportEmail={invite?.support_email}
    >
      <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm">
        <button
          type="button"
          onClick={() => router.push(`/assess/${encodeURIComponent(inviteToken)}`)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Invitation
        </button>

        <div className="mt-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#EEF2FF] text-[#1E296B]">
            <Mail className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0F172A]">Confirm Email &amp; Verify OTP</h1>
            <p className="text-xs text-[#64748B]">
              Invited email:{' '}
              <span className="font-mono font-medium text-[#0F172A]">
                {invite?.masked_email ?? '…'}
              </span>
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
          >
            {errorMsg}
          </div>
        )}

        {smtpWarning && (
          <div
            role="alert"
            className="mt-4 rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]"
          >
            {smtpWarning}
          </div>
        )}

        {lockSeconds > 0 && (
          <div className="mt-4 rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E] sb-tabular">
            OTP verification temporarily locked. Unlocking in {Math.floor(lockSeconds / 60)}m{' '}
            {lockSeconds % 60}s.
          </div>
        )}

        {!otpRequested ? (
          <form onSubmit={handleRequestOtp} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="confirm-email-input"
                className="block text-xs font-semibold text-[#334155] mb-1.5"
              >
                Confirm your full email address
              </label>
              <input
                id="confirm-email-input"
                type="email"
                required
                value={confirmedEmail}
                onChange={(e) => setConfirmedEmail(e.target.value)}
                placeholder={invite?.masked_email ?? 'you@example.com'}
                className="sb-focus-ring w-full h-10 rounded-[8px] border border-[#E2E8F0] px-3 text-sm text-[#0F172A]"
              />
              <p className="mt-1.5 text-xs text-[#64748B]">
                We will send a 6-digit one-time passcode valid for 10 minutes.
              </p>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loadingRequest}
              disabled={!confirmedEmail.trim() || cooldownSeconds > 0}
              className="w-full"
            >
              Send Verification Code
            </Button>
          </form>
        ) : (
          <div className="mt-6 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#334155]">
                  Enter 6-digit verification code
                </span>
                <StatusPill tone="info">Sent to {invite?.masked_email}</StatusPill>
              </div>

              <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit OTP code">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    aria-label={`OTP digit ${idx + 1}`}
                    value={digit}
                    disabled={lockSeconds > 0}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    className="sb-focus-ring h-12 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] text-center font-mono text-lg font-bold text-[#0F172A] sb-tabular"
                  />
                ))}
              </div>
            </div>

            {devOtpHint && (
              <div className="flex items-center justify-between rounded-[8px] border border-[#DDD6FE] bg-[#F5F3FF] px-3 py-2 text-xs text-[#5B21B6]">
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Dev Mail Outbox OTP: <strong className="font-mono">{devOtpHint}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const chars = devOtpHint.split('');
                    setOtpDigits(chars);
                    void handleVerifyOtp(devOtpHint);
                  }}
                  className="font-semibold underline cursor-pointer"
                >
                  Auto-fill
                </button>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              loading={loadingVerify}
              disabled={lockSeconds > 0 || otpDigits.join('').length < 6}
              onClick={() => void handleVerifyOtp()}
              className="w-full"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verify &amp; Continue
            </Button>

            <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] text-xs">
              <span className="text-[#64748B]">Didn&apos;t receive the code?</span>
              <button
                type="button"
                disabled={cooldownSeconds > 0 || loadingRequest}
                onClick={() => void handleRequestOtp()}
                className="inline-flex items-center gap-1 font-medium text-[#1E296B] disabled:text-[#94A3B8] cursor-pointer disabled:cursor-not-allowed sb-tabular"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                {cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : 'Resend Code'}
              </button>
            </div>
          </div>
        )}
      </section>
    </CandidateShell>
  );
}
