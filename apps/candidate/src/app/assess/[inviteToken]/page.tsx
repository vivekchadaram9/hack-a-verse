'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { formatLanguageLabel, type CandidateInvitationSummaryDTO } from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Code2,
  FileCheck2,
  Shield,
} from 'lucide-react';
import { CandidateShell } from '@/components/CandidateShell';
import { ApiClientError, candidateApi } from '@/lib/api';

export default function InvitationLandingPage() {
  const params = useParams<{ inviteToken: string }>();
  const router = useRouter();
  const inviteToken = decodeURIComponent(params.inviteToken);

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<CandidateInvitationSummaryDTO | null>(null);
  const [errorState, setErrorState] = useState<{
    code: string;
    message: string;
    requestId?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    candidateApi
      .getInvitation(inviteToken)
      .then((data) => {
        if (!active) return;
        setInvite(data);
        setErrorState(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setErrorState({
            code: err.code,
            message: err.message,
            requestId: err.requestId,
          });
        } else {
          setErrorState({
            code: 'NETWORK_ERROR',
            message: 'Unable to reach assessment server. Please check your connection and retry.',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [inviteToken]);

  if (loading) {
    return (
      <CandidateShell stepLabel="Validating Invitation">
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-8 shadow-sm space-y-4 animate-pulse">
          <div className="h-4 w-32 rounded bg-[#E2E8F0]" />
          <div className="h-7 w-3/4 rounded bg-[#E2E8F0]" />
          <div className="h-20 w-full rounded bg-[#F1F5F9]" />
          <div className="h-10 w-44 rounded bg-[#E2E8F0]" />
        </div>
      </CandidateShell>
    );
  }

  // Dedicated Terminal States (no OTP form)
  if (errorState?.code === 'INVITE_EXPIRED') {
    return (
      <CandidateShell stepLabel="Invitation Expired">
        <section className="rounded-[12px] border border-[#FDE68A] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FFFBEB] text-[#D97706]">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#0F172A]">Assessment Link Expired</h1>
          <p className="mt-2 text-sm text-[#475569]">
            This invitation window has closed. Please contact your recruiter if you need a new
            assessment window scheduled.
          </p>
          {errorState.requestId && (
            <p className="mt-4 text-xs font-mono text-[#64748B]">Ref: {errorState.requestId}</p>
          )}
        </section>
      </CandidateShell>
    );
  }

  if (errorState?.code === 'INVITE_ALREADY_SUBMITTED') {
    return (
      <CandidateShell stepLabel="Already Submitted">
        <section className="rounded-[12px] border border-[#A7F3D0] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#0F172A]">
            Assessment Already Submitted
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            Your responses for this invitation have already been finalized and recorded. No further
            action is needed—you may safely close this tab.
          </p>
        </section>
      </CandidateShell>
    );
  }

  if (errorState?.code === 'INVITE_REVOKED') {
    return (
      <CandidateShell stepLabel="Invitation Revoked">
        <section className="rounded-[12px] border border-[#FECACA] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
            <Ban className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#0F172A]">Invitation Revoked</h1>
          <p className="mt-2 text-sm text-[#475569]">
            This assessment invitation is no longer active. Please reach out to your recruiting team
            for details.
          </p>
        </section>
      </CandidateShell>
    );
  }

  if (errorState || !invite) {
    return (
      <CandidateShell stepLabel="Invitation Unavailable">
        <section className="rounded-[12px] border border-[#FECACA] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#0F172A]">Unable to Load Assessment</h1>
          <p className="mt-2 text-sm text-[#475569]">{errorState?.message}</p>
          {errorState?.requestId && (
            <p className="mt-3 text-xs font-mono text-[#64748B]">Request ID: {errorState.requestId}</p>
          )}
        </section>
      </CandidateShell>
    );
  }

  const hasCoding =
    invite.assessment_type === 'CODING' || invite.assessment_type === 'COMBINED';
  const hasPsych =
    invite.assessment_type === 'PSYCHOMETRIC' || invite.assessment_type === 'COMBINED';
  const expiresLabel = new Date(invite.expires_at).toLocaleString();

  return (
    <CandidateShell stepLabel="Step 1 of 4 · Invitation" supportEmail={invite.support_email}>
      <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6D5DFC]">
            {invite.organisation_name}
          </span>
          <StatusPill tone="info">Expires {expiresLabel}</StatusPill>
        </div>

        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A]">
          {invite.campaign_title}
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          Welcome, <strong className="text-[#0F172A]">{invite.candidate_display_name}</strong>.
          You have been invited to complete this online assessment linked to{' '}
          <span className="font-mono text-[#0F172A]">{invite.masked_email}</span>.
        </p>

        {/* Assessment Composition */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {hasCoding && (
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1E296B]">
                <Code2 className="h-4 w-4 text-[#6D5DFC]" aria-hidden="true" />
                Coding Examination
              </div>
              <p className="mt-1.5 text-xs text-[#475569] sb-tabular">
                {invite.coding_question_count} problem(s) ·{' '}
                {invite.configuration.coding_duration_minutes} minutes timed
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Languages: {invite.configuration.allowed_languages.map(formatLanguageLabel).join(', ')}
              </p>
            </div>
          )}

          {hasPsych && (
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1E296B]">
                <FileCheck2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                Workplace Style Inventory
              </div>
              <p className="mt-1.5 text-xs text-[#475569] sb-tabular">
                {invite.psychometric_item_count} behavioural preference items · ~
                {invite.configuration.psychometric_soft_minutes || 15} min typical pace
              </p>
              <p className="mt-1 text-xs text-[#64748B]">Untimed · No right or wrong answers</p>
            </div>
          )}
        </div>

        <div className="mt-6 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex items-start gap-3 text-xs text-[#475569]">
          <Shield className="h-4 w-4 shrink-0 mt-0.5 text-[#1E296B]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#0F172A]">One-Time Email Verification Required</p>
            <p className="mt-0.5">
              No permanent account is required. You will confirm your email with a 6-digit one-time
              passcode before reviewing full instructions and running system checks.
            </p>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-end">
          <Button
            variant="primary"
            size="lg"
            onClick={() => router.push(`/assess/${encodeURIComponent(inviteToken)}/verify`)}
          >
            Verify Email to Begin
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </section>
    </CandidateShell>
  );
}
