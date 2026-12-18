'use client';

import React from 'react';
import { Button, SignalBenchLogo, StatusPill } from '@signalbench/ui';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  HelpCircle,
  Monitor,
  WifiOff,
} from 'lucide-react';
import type { AssessmentType, CandidateCodingQuestionDTO } from '@signalbench/contracts';

export interface CandidateHeaderProps {
  campaignTitle: string;
  assessmentType: AssessmentType;
  activeSection: 'CODING' | 'PSYCHOMETRIC';
  onSelectSection: (section: 'CODING' | 'PSYCHOMETRIC') => void;
  codingQuestions: CandidateCodingQuestionDTO[];
  activeQuestionIndex: number;
  onSelectQuestion: (idx: number) => void;
  submittedQuestionIds: Set<string>;
  flaggedQuestionIds: Set<string>;
  psychAnsweredCount: number;
  psychTotalCount: number;
  remainingSeconds: number | null;
  isOffline: boolean;
  autosaveLabel: string;
  screenShareEnabled: boolean;
  screenShareActive: boolean;
  cameraEnabled: boolean;
  cameraActive: boolean;
  recordingActive?: boolean;
  thinkAloudActive?: boolean;
  onOpenHelp: () => void;
  onOpenOverview: () => void;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CandidateHeader({
  campaignTitle,
  assessmentType,
  activeSection,
  onSelectSection,
  codingQuestions,
  activeQuestionIndex,
  onSelectQuestion,
  submittedQuestionIds,
  flaggedQuestionIds,
  psychAnsweredCount,
  psychTotalCount,
  remainingSeconds,
  isOffline,
  autosaveLabel,
  screenShareEnabled,
  screenShareActive,
  cameraEnabled,
  cameraActive,
  recordingActive,
  thinkAloudActive,
  onOpenHelp,
  onOpenOverview,
}: CandidateHeaderProps) {
  const timerUrgency =
    remainingSeconds === null
      ? 'normal'
      : remainingSeconds < 60
        ? 'danger'
        : remainingSeconds < 300
          ? 'warning'
          : 'normal';

  const timerClasses =
    timerUrgency === 'danger'
      ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
      : timerUrgency === 'warning'
        ? 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
        : 'bg-[#F1F5F9] text-[#0F172A] border-[#E2E8F0]';

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-3 min-w-0">
          <SignalBenchLogo variant="light" compact />
          <div className="hidden md:block h-5 w-px bg-[#E2E8F0]" />
          <span className="hidden md:inline truncate max-w-[220px] text-sm font-semibold text-[#0F172A]">
            {campaignTitle}
          </span>
        </div>

        {/* Section & Question Switcher */}
        <nav aria-label="Assessment sections" className="flex items-center gap-1.5 overflow-x-auto">
          {(assessmentType === 'CODING' || assessmentType === 'COMBINED') &&
            codingQuestions.map((q, idx) => {
              const isActive = activeSection === 'CODING' && activeQuestionIndex === idx;
              const isSubmitted = submittedQuestionIds.has(q.question_id);
              const isFlagged = flaggedQuestionIds.has(q.question_id);
              return (
                <button
                  key={q.question_id}
                  type="button"
                  onClick={() => {
                    onSelectSection('CODING');
                    onSelectQuestion(idx);
                  }}
                  className={`sb-focus-ring inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#1E296B] text-white border-[#1E296B]'
                      : isSubmitted
                        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] hover:bg-[#D1FAE5]'
                        : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <span>Q{idx + 1}</span>
                  {isSubmitted && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                  {isFlagged && !isActive && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" title="Marked for review" />
                  )}
                </button>
              );
            })}

          {(assessmentType === 'PSYCHOMETRIC' || assessmentType === 'COMBINED') && (
            <button
              type="button"
              onClick={() => onSelectSection('PSYCHOMETRIC')}
              title="Workplace Behavioural Preferences (Non-diagnostic)"
              className={`sb-focus-ring inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap sb-tabular ${
                activeSection === 'PSYCHOMETRIC'
                  ? 'bg-[#6D5DFC] text-white border-[#6D5DFC]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <span>Behavioural Profile</span>
              <span className="opacity-80">
                {psychAnsweredCount}/{psychTotalCount}
              </span>
            </button>
          )}
        </nav>

        {/* Status, Timer & Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          {(recordingActive || thinkAloudActive) && (
            <span className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
              <span className="h-2 w-2 rounded-full bg-[#DC2626] animate-pulse" aria-hidden="true" />
              REC{thinkAloudActive ? ' · Think-Aloud' : ''}
            </span>
          )}
          {isOffline ? (
            <StatusPill tone="warning">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Offline (Saved Locally)</span>
            </StatusPill>
          ) : (
            <span className="hidden lg:inline text-xs text-[#64748B]">{autosaveLabel}</span>
          )}

          {screenShareEnabled && (
            <span
              className={`hidden xl:inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border ${
                screenShareActive
                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                  : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
              }`}
              title={screenShareActive ? 'Screen sharing active' : 'Screen sharing stopped'}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              {screenShareActive ? 'Sharing' : 'Stopped'}
            </span>
          )}

          {cameraEnabled && (
            <span
              className={`hidden xl:inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border ${
                cameraActive
                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                  : 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
              }`}
              title={cameraActive ? 'Camera active' : 'Camera unavailable'}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}

          {remainingSeconds !== null && activeSection === 'CODING' && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-sm font-mono font-semibold sb-tabular ${timerClasses}`}
              aria-live={timerUrgency === 'danger' ? 'assertive' : 'off'}
              title="Server-authoritative remaining coding duration"
            >
              {timerUrgency === 'danger' ? (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{formatDuration(remainingSeconds)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="sb-focus-ring inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
            aria-label="Help and Assessment Rules"
            title="Help & Rules"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </button>

          <Button variant="primary" size="sm" onClick={onOpenOverview}>
            Finish Exam
          </Button>
        </div>
      </div>
    </header>
  );
}
