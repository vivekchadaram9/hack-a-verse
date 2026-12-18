'use client';

import React from 'react';
import { Button, StatusPill } from '@signalbench/ui';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  MonitorOff,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AssessmentConfiguration,
  AssessmentType,
  CandidateCodingQuestionDTO,
} from '@signalbench/contracts';

export function ExamOverviewModal({
  open,
  onClose,
  onConfirmSubmit,
  submitting,
  assessmentType,
  codingQuestions,
  submittedQuestionIds,
  draftQuestionIds,
  flaggedQuestionIds,
  psychAnsweredCount,
  psychTotalCount,
  onNavigateCoding,
  onNavigatePsychometric,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmSubmit: (confirmIncomplete: boolean) => void;
  submitting: boolean;
  assessmentType: AssessmentType;
  codingQuestions: CandidateCodingQuestionDTO[];
  submittedQuestionIds: Set<string>;
  draftQuestionIds: Set<string>;
  flaggedQuestionIds: Set<string>;
  psychAnsweredCount: number;
  psychTotalCount: number;
  onNavigateCoding: (idx: number) => void;
  onNavigatePsychometric: () => void;
}) {
  if (!open) return null;

  const hasCoding = assessmentType === 'CODING' || assessmentType === 'COMBINED';
  const hasPsych = assessmentType === 'PSYCHOMETRIC' || assessmentType === 'COMBINED';

  const unsubmittedCoding = hasCoding
    ? codingQuestions.filter((q) => !submittedQuestionIds.has(q.question_id)).length
    : 0;
  const unansweredPsych = hasPsych ? Math.max(0, psychTotalCount - psychAnsweredCount) : 0;
  const isIncomplete = unsubmittedCoding > 0 || unansweredPsych > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="overview-modal-title"
    >
      <div className="w-full max-w-lg rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="overview-modal-title" className="text-lg font-bold text-[#0F172A]">
              Review &amp; Submit Assessment
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Confirm your section progress before finalizing. Once submitted, answers cannot be edited.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="sb-focus-ring rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {hasCoding && (
            <div className="rounded-[8px] border border-[#E2E8F0] p-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  Coding Questions
                </span>
                <span className="text-xs font-medium text-[#0F172A] sb-tabular">
                  {submittedQuestionIds.size} / {codingQuestions.length} Submitted
                </span>
              </div>
              <div className="space-y-2">
                {codingQuestions.map((q, idx) => {
                  const isSubmitted = submittedQuestionIds.has(q.question_id);
                  const hasDraft = draftQuestionIds.has(q.question_id);
                  const isFlagged = flaggedQuestionIds.has(q.question_id);
                  return (
                    <div
                      key={q.question_id}
                      className="flex items-center justify-between rounded-md bg-[#F8FAFC] px-3 py-2 text-sm"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateCoding(idx);
                          onClose();
                        }}
                        className="text-left font-medium text-[#1E296B] hover:underline cursor-pointer"
                      >
                        Q{idx + 1}. {q.title}
                      </button>
                      <div className="flex items-center gap-2">
                        {isFlagged && (
                          <Flag className="h-3.5 w-3.5 text-[#D97706]" aria-label="Marked for review" />
                        )}
                        {isSubmitted ? (
                          <StatusPill tone="success">Submitted</StatusPill>
                        ) : hasDraft ? (
                          <StatusPill tone="warning">Draft Only (Not Submitted)</StatusPill>
                        ) : (
                          <StatusPill tone="neutral">Not Started</StatusPill>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hasPsych && (
            <div className="rounded-[8px] border border-[#E2E8F0] p-3.5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                  Workplace Behavioural Inventory (WBPI-40)
                </p>
                <p className="mt-0.5 text-sm text-[#0F172A] sb-tabular">
                  {psychAnsweredCount} of {psychTotalCount} items answered
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unansweredPsych === 0 ? (
                  <StatusPill tone="success">Complete</StatusPill>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onNavigatePsychometric();
                      onClose();
                    }}
                  >
                    Resume ({unansweredPsych} left)
                  </Button>
                )}
              </div>
            </div>
          )}

          {isIncomplete && (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" aria-hidden="true" />
              <div>
                <p className="font-semibold">Incomplete Items Detected</p>
                <p className="mt-0.5">
                  {unsubmittedCoding > 0 &&
                    `${unsubmittedCoding} coding problem(s) have not been submitted via "Submit Code". `}
                  {unansweredPsych > 0 &&
                    `${unansweredPsych} workplace preference item(s) remain unanswered.`}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Continue Working
          </Button>
          <Button
            variant={isIncomplete ? 'danger' : 'primary'}
            loading={submitting}
            onClick={() => onConfirmSubmit(isIncomplete)}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isIncomplete ? 'Submit Anyway' : 'Confirm Final Submission'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function HelpRulesModal({
  open,
  onClose,
  configuration,
  supportEmail,
}: {
  open: boolean;
  onClose: () => void;
  configuration: AssessmentConfiguration;
  supportEmail: string;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="w-full max-w-md rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#1E296B]" aria-hidden="true" />
            <h2 id="help-modal-title" className="text-base font-bold text-[#0F172A]">
              Assessment Rules &amp; Support
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="sb-focus-ring rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9]"
            aria-label="Close help modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="mt-4 space-y-2.5 text-sm text-[#475569] list-disc pl-5">
          <li>Your code drafts and psychometric answers autosave locally and sync to the server.</li>
          <li>
            <strong>Run Sample Tests</strong> checks public examples only.{' '}
            <strong>Submit Code</strong> evaluates your solution against all hidden test cases.
          </li>
          <li>
            Active monitoring:{' '}
            {[
              configuration.enable_screen_share && 'Screen sharing',
              configuration.enable_camera_proctoring && 'Camera availability',
              configuration.enable_tab_monitoring && 'Tab/focus telemetry',
            ]
              .filter(Boolean)
              .join(', ') || 'Standard session telemetry'}
            .
          </li>
          <li>
            If you lose internet connectivity, keep this tab open—your work is preserved locally and
            retries automatically.
          </li>
        </ul>

        <p className="mt-4 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] p-3 text-xs text-[#475569]">
          Need assistance? Contact: <span className="font-medium text-[#0F172A]">{supportEmail}</span>
        </p>

        <div className="mt-5 flex justify-end">
          <Button variant="primary" size="sm" onClick={onClose}>
            Return to Assessment
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ScreenShareInterruptedModal({
  open,
  onReshare,
  onDismissWarning,
}: {
  open: boolean;
  onReshare: () => void;
  onDismissWarning: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="screenshare-modal-title"
    >
      <div className="w-full max-w-md rounded-[12px] border border-[#FECACA] bg-white p-6 shadow-xl">
        <div className="flex items-center gap-2.5 text-[#DC2626]">
          <MonitorOff className="h-5 w-5" aria-hidden="true" />
          <h2 id="screenshare-modal-title" className="text-base font-bold">
            Screen Sharing Was Stopped
          </h2>
        </div>
        <p className="mt-2.5 text-sm text-[#475569]">
          Your display capture track ended during the assessment. Your code and answers remain safely
          saved. Please re-enable screen sharing to continue with uninterrupted session compliance.
        </p>
        <div className="mt-5 flex items-center justify-end gap-3">
          <Button variant="ghost" size="sm" onClick={onDismissWarning}>
            Continue Without Re-sharing
          </Button>
          <Button variant="primary" size="sm" onClick={onReshare}>
            Re-share Screen
          </Button>
        </div>
      </div>
    </div>
  );
}
