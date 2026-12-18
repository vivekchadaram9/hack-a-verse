'use client';

import React from 'react';
import { CheckCircle2, Clock, Layers, ShieldCheck, Users } from 'lucide-react';
import { ExtractedSkill } from '@signalbench/contracts';
import { AssessmentTypeBadge } from '@/components/AssessmentBadges';

export interface WizardSummaryProps {
  campaignName: string;
  jobTitle: string;
  seniority: string;
  minYoe: number;
  maxYoe: number;
  skills: ExtractedSkill[];
  candidates: Array<{ assigned_assessment_type: string }>;
  codingDurationMin: number;
  psychometricDurationMin: number;
  assessmentLocked: boolean;
  validatedQuestionsCount: number;
  totalQuestionsCount: number;
}

export function WizardSummarySidebar({
  campaignName,
  jobTitle,
  seniority,
  minYoe,
  maxYoe,
  skills,
  candidates,
  codingDurationMin,
  psychometricDurationMin,
  assessmentLocked,
  validatedQuestionsCount,
  totalQuestionsCount,
}: WizardSummaryProps) {
  const selectedSkills = skills.filter((s) => s.is_selected !== false);
  const codingCount = candidates.filter(
    (c) => c.assigned_assessment_type === 'CODING' || c.assigned_assessment_type === 'COMBINED'
  ).length;
  const psychCount = candidates.filter(
    (c) => c.assigned_assessment_type === 'PSYCHOMETRIC' || c.assigned_assessment_type === 'COMBINED'
  ).length;
  const bothCount = candidates.filter((c) => c.assigned_assessment_type === 'COMBINED').length;

  return (
    <aside className="lg:sticky lg:top-[92px]">
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
          <h3 className="text-sm font-bold text-[#0F172A]">Campaign summary</h3>
          {assessmentLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
              <ShieldCheck className="h-3 w-3" />
              Locked
            </span>
          )}
        </div>

        <div className="mt-4 space-y-4 text-xs">
          <div>
            <p className="font-semibold text-[#64748B] uppercase tracking-wider text-[10px]">
              Role &amp; Campaign
            </p>
            <p className="mt-1 text-sm font-semibold text-[#0F172A]">
              {campaignName || 'Untitled campaign'}
            </p>
            <p className="text-[#475569]">
              {jobTitle || 'Role title pending'} · {seniority} ({minYoe}–{maxYoe} yrs)
            </p>
          </div>

          <div>
            <p className="font-semibold text-[#64748B] uppercase tracking-wider text-[10px]">
              Selected skills ({selectedSkills.length})
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {selectedSkills.slice(0, 8).map((s, idx) => (
                <span
                  key={s.skill_id ?? `${s.name}-${idx}`}
                  className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#334155]"
                >
                  {s.name}
                </span>
              ))}
              {selectedSkills.length > 8 && (
                <span className="text-[11px] text-[#64748B]">
                  +{selectedSkills.length - 8} more
                </span>
              )}
              {selectedSkills.length === 0 && (
                <span className="text-[#94A3B8]">Extract or add skills in Step 1</span>
              )}
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] pt-3">
            <p className="flex items-center gap-1.5 font-semibold text-[#64748B] uppercase tracking-wider text-[10px]">
              <Users className="h-3 w-3" />
              Candidate assignments ({candidates.length})
            </p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <AssessmentTypeBadge type="CODING" />
                <span className="font-semibold text-[#0F172A] sb-tabular">
                  {candidates.filter((c) => c.assigned_assessment_type === 'CODING').length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <AssessmentTypeBadge type="PSYCHOMETRIC" />
                <span className="font-semibold text-[#0F172A] sb-tabular">
                  {candidates.filter((c) => c.assigned_assessment_type === 'PSYCHOMETRIC').length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <AssessmentTypeBadge type="COMBINED" />
                <span className="font-semibold text-[#0F172A] sb-tabular">{bothCount}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] pt-3">
            <p className="flex items-center gap-1.5 font-semibold text-[#64748B] uppercase tracking-wider text-[10px]">
              <Clock className="h-3 w-3" />
              Duration by assessment
            </p>
            <div className="mt-2 space-y-1 text-[#334155]">
              {codingCount > 0 && (
                <div className="flex justify-between">
                  <span>Coding section</span>
                  <span className="font-semibold sb-tabular">{codingDurationMin} min</span>
                </div>
              )}
              {psychCount > 0 && (
                <div className="flex justify-between">
                  <span>Psychometric (WBPI-40)</span>
                  <span className="font-semibold sb-tabular">{psychometricDurationMin} min</span>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-[#E2E8F0] pt-1 font-semibold text-[#1E296B]">
                <span>Both combined</span>
                <span className="sb-tabular">{codingDurationMin + psychometricDurationMin} min</span>
              </div>
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] pt-3">
            <p className="flex items-center gap-1.5 font-semibold text-[#64748B] uppercase tracking-wider text-[10px]">
              <Layers className="h-3 w-3" />
              Question readiness
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-[#334155]">
              <CheckCircle2
                className={`h-3.5 w-3.5 ${
                  totalQuestionsCount > 0 && validatedQuestionsCount === totalQuestionsCount
                    ? 'text-[#10B981]'
                    : 'text-[#94A3B8]'
                }`}
              />
              <span className="sb-tabular">
                {validatedQuestionsCount}/{totalQuestionsCount} variants sandbox-validated
              </span>
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
