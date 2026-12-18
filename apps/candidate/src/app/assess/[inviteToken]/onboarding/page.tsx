'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { formatLanguageLabel, type CandidateInvitationSummaryDTO } from '@signalbench/contracts';
import { Button, StatusPill } from '@signalbench/ui';
import { ArrowRight, Eye, FileText, Info, ShieldAlert } from 'lucide-react';
import { CandidateShell } from '@/components/CandidateShell';
import { candidateApi, getCandidateToken } from '@/lib/api';

export default function OnboardingConsentPage() {
  const params = useParams<{ inviteToken: string }>();
  const router = useRouter();
  const inviteToken = decodeURIComponent(params.inviteToken);

  const [invite, setInvite] = useState<CandidateInvitationSummaryDTO | null>(null);
  const [consentData, setConsentData] = useState(false);
  const [consentMonitoring, setConsentMonitoring] = useState(false);
  const [consentPsychometric, setConsentPsychometric] = useState(false);

  useEffect(() => {
    const jwt = getCandidateToken(inviteToken);
    if (!jwt) {
      router.replace(`/assess/${encodeURIComponent(inviteToken)}/verify`);
      return;
    }

    candidateApi
      .getInvitation(inviteToken)
      .then((data) => {
        setInvite(data);
        if (data.assessment_type === 'CODING') {
          setConsentPsychometric(true);
        }
      })
      .catch(() => {
        router.replace(`/assess/${encodeURIComponent(inviteToken)}`);
      });
  }, [inviteToken, router]);

  if (!invite) {
    return (
      <CandidateShell stepLabel="Loading Instructions">
        <div className="h-64 rounded-[12px] border border-[#E2E8F0] bg-white animate-pulse" />
      </CandidateShell>
    );
  }

  const cfg = invite.configuration;
  const hasCoding =
    invite.assessment_type === 'CODING' || invite.assessment_type === 'COMBINED';
  const hasPsych =
    invite.assessment_type === 'PSYCHOMETRIC' || invite.assessment_type === 'COMBINED';

  const monitoringDisclosures = [
    (hasCoding || cfg.enable_screen_share) &&
      'Screen Sharing & Recording: Your screen will be recorded continuously during the examination to protect assessment integrity.',
    (hasCoding || cfg.enable_camera_proctoring) &&
      'Camera Recording: Your webcam video will be recorded throughout the examination session with explicit permission.',
    (hasCoding || cfg.enable_mic_check) &&
      'Microphone & Think-Aloud Speech: Your microphone audio and live problem-solving explanations will be recorded and transcribed to evaluate technical reasoning.',
    cfg.enable_tab_monitoring &&
      'Full-Screen & Navigation Telemetry: Full-screen mode is required after device setup; tab switches, focus changes, and clipboard attempts are logged.',
  ].filter(Boolean) as string[];

  const requiresMonitoringConsent = monitoringDisclosures.length > 0;
  const allAccepted =
    consentData &&
    (!requiresMonitoringConsent || consentMonitoring) &&
    (!hasPsych || consentPsychometric);

  const handleContinue = () => {
    if (!allAccepted) return;
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(
        `sb_consent_${inviteToken}`,
        JSON.stringify({
          data_processing: true,
          proctoring_monitoring: requiresMonitoringConsent ? consentMonitoring : false,
          psychometric_disclosure: hasPsych ? consentPsychometric : false,
        })
      );
    }
    router.push(`/assess/${encodeURIComponent(inviteToken)}/readiness`);
  };

  return (
    <CandidateShell
      stepLabel="Step 3 of 4 · Instructions & Consent"
      maxWidthClass="max-w-[740px]"
      supportEmail={invite.support_email}
    >
      <div className="space-y-5">
        <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6D5DFC]">
                {invite.organisation_name}
              </span>
              <h1 className="mt-1 text-xl font-bold text-[#0F172A]">
                Instructions, Rules &amp; Privacy Disclosure
              </h1>
            </div>
            <StatusPill tone="info">{invite.assessment_type}</StatusPill>
          </div>

          {/* Assessment Facts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
            <div>
              <span className="text-[#64748B]">Coding Duration</span>
              <p className="mt-0.5 font-semibold text-[#0F172A] sb-tabular">
                {hasCoding ? `${cfg.coding_duration_minutes} mins (Timed)` : 'N/A'}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Questions</span>
              <p className="mt-0.5 font-semibold text-[#0F172A] sb-tabular">
                {hasCoding ? `${invite.coding_question_count} Coding` : ''}
                {hasCoding && hasPsych ? ' + ' : ''}
                {hasPsych ? `${invite.psychometric_item_count} Items` : ''}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Languages</span>
              <p className="mt-0.5 font-semibold text-[#0F172A]">
                {hasCoding ? cfg.allowed_languages.map(formatLanguageLabel).join(', ') : 'None'}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Auto-Submit Policy</span>
              <p className="mt-0.5 font-semibold text-[#0F172A]">
                {cfg.auto_submit_on_expiry ? 'Auto-submits at expiry' : 'Manual submit'}
              </p>
            </div>
          </div>

          {/* Rules & Submission Policy */}
          <div className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <FileText className="h-4 w-4 text-[#1E296B]" aria-hidden="true" />
              Assessment Rules &amp; Navigation Policy
            </h2>
            <ul className="space-y-1.5 text-sm text-[#475569] list-disc pl-5">
              <li>
                The server-authoritative timer starts only when you click{' '}
                <strong>Start Assessment</strong> after system checks pass.
              </li>
              <li>
                You may navigate freely between assigned questions and sections prior to final
                submission; all code drafts and responses autosave continuously.
              </li>
              <li>
                In coding problems, <strong>Run Sample Tests</strong> executes public examples only.
                You must click <strong>Submit Code</strong> to evaluate hidden test cases.
              </li>
              <li>
                Once finalized, your submission is locked and cannot be edited unless explicitly
                reopened by an authorized administrator.
              </li>
            </ul>
          </div>

          {/* Transparent Proctoring & Privacy Notice */}
          <div className="space-y-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <Eye className="h-4 w-4 text-[#6D5DFC]" aria-hidden="true" />
              Monitoring Transparency &amp; Privacy Notice
            </h2>
            {monitoringDisclosures.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-[#475569] list-disc pl-5">
                {monitoringDisclosures.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#475569]">
                Standard session integrity logging (timestamps and connection state) is active. No
                camera, microphone, or screen-capture sensors are enabled for this assessment.
              </p>
            )}
            <p className="text-xs text-[#64748B] pt-1">
              Note: Browser monitoring cannot guarantee device-level lockdown; recorded telemetry
              events (such as focus changes or network drops) are reviewed proportionally and never
              automatically treated as misconduct. Only data required to evaluate your assessment is
              collected and shared with {invite.organisation_name}.
            </p>
          </div>

          {/* Non-Diagnostic Psychometric Notice */}
          {hasPsych && (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[#DDD6FE] bg-[#F5F3FF]/60 p-4 text-xs text-[#4C1D95]">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#6D5DFC]" aria-hidden="true" />
              <div>
                <p className="font-semibold">Workplace Behavioural Inventory Disclosure</p>
                <p className="mt-0.5">
                  This workplace behavioural inventory explores work-style preferences. There are no
                  right or wrong answers, and results are never clinical diagnoses.
                </p>
              </div>
            </div>
          )}

          {/* Dynamic Consent Checkboxes */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
              <ShieldAlert className="h-4 w-4 text-[#1E296B]" aria-hidden="true" />
              Required Acknowledgements
            </h2>

            <label className="flex items-start gap-3 rounded-[8px] border border-[#E2E8F0] p-3 text-sm cursor-pointer hover:bg-[#F8FAFC]">
              <input
                type="checkbox"
                checked={consentData}
                onChange={(e) => setConsentData(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1E296B]"
              />
              <span className="text-[#334155]">
                I agree to the assessment rules, submission policy, and processing of my assessment
                responses by <strong>{invite.organisation_name}</strong>.
              </span>
            </label>

            {requiresMonitoringConsent && (
              <label className="flex items-start gap-3 rounded-[8px] border border-[#E2E8F0] p-3 text-sm cursor-pointer hover:bg-[#F8FAFC]">
                <input
                  type="checkbox"
                  checked={consentMonitoring}
                  onChange={(e) => setConsentMonitoring(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1E296B]"
                />
                <span className="text-[#334155]">
                  I acknowledge and consent to the enabled integrity checks listed above (
                  {[
                    cfg.enable_screen_share && 'screen sharing',
                    cfg.enable_camera_proctoring && 'camera check',
                    cfg.enable_mic_check && 'microphone check',
                    cfg.enable_tab_monitoring && 'tab/focus telemetry',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  ).
                </span>
              </label>
            )}

            {hasPsych && (
              <label className="flex items-start gap-3 rounded-[8px] border border-[#E2E8F0] p-3 text-sm cursor-pointer hover:bg-[#F8FAFC]">
                <input
                  type="checkbox"
                  checked={consentPsychometric}
                  onChange={(e) => setConsentPsychometric(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1E296B]"
                />
                <span className="text-[#334155]">
                  I understand that the Workplace Behavioural Preferences Inventory is non-diagnostic
                  and reflects work-style preferences only.
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[#64748B]">
              Support: <span className="font-medium">{invite.support_email}</span>
            </span>
            <Button
              variant="primary"
              size="lg"
              disabled={!allAccepted}
              onClick={handleContinue}
            >
              I Agree &amp; Continue to System Checks
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </section>
      </div>
    </CandidateShell>
  );
}
