'use client';

import React from 'react';
import { Code2, Layers, Sparkles } from 'lucide-react';
import { StatusPill, StatusTone } from '@signalbench/ui';

export function AssessmentTypeBadge({ type }: { type: string }) {
  if (type === 'CODING') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E296B]">
        <Code2 className="h-3 w-3 text-[#6D5DFC]" />
        Coding only
      </span>
    );
  }
  if (type === 'PSYCHOMETRIC') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD6FE] bg-[#F5F3FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B21B6]">
        <Sparkles className="h-3 w-3 text-[#6D5DFC]" />
        Psychometric only
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
      <Layers className="h-3 w-3 text-[#10B981]" />
      Both assessments
    </span>
  );
}

const STATUS_TONE: Record<string, StatusTone> = {
  ACTIVE: 'success',
  COMPLETED: 'success',
  REPORT_READY: 'success',
  DELIVERED: 'success',
  APPROVED: 'success',
  LOCKED: 'success',
  READY: 'info',
  SCHEDULED: 'info',
  INVITED: 'info',
  IN_PROGRESS: 'ai',
  EVALUATING: 'ai',
  PROCESSING: 'ai',
  OTP_VERIFIED: 'ai',
  EMAIL_VERIFIED: 'ai',
  SUBMITTED: 'success',
  DRAFT: 'neutral',
  PENDING: 'neutral',
  ARCHIVED: 'neutral',
  RETRYING: 'warning',
  EXPIRED: 'warning',
  PAUSED: 'warning',
  CANCELLED: 'danger',
  REVOKED: 'danger',
  DEAD_LETTER: 'danger',
  FAILED: 'danger',
};

export function WorkflowStatusPill({ status }: { status: string }) {
  const tone = STATUS_TONE[status] ?? 'neutral';
  const label = status
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
  return <StatusPill tone={tone}>{label}</StatusPill>;
}
