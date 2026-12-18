import React from 'react';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'ai';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
  info: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  success: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  ai: 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]',
};

const DOT_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[#64748B]',
  info: 'bg-[#2563EB]',
  success: 'bg-[#10B981]',
  warning: 'bg-[#D97706]',
  danger: 'bg-[#DC2626]',
  ai: 'bg-[#6D5DFC]',
};

export interface StatusPillProps {
  tone?: StatusTone;
  children: React.ReactNode;
  showDot?: boolean;
  className?: string;
}

export function StatusPill({
  tone = 'neutral',
  children,
  showDot = true,
  className = '',
}: StatusPillProps) {
  return (
    <span className={`sb-pill sb-tabular ${TONE_CLASSES[tone]} ${className}`}>
      {showDot && (
        <span
          className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone]}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
