import React from 'react';
import { SignalBenchLogo, StatusPill } from '@signalbench/ui';
import { Lock } from 'lucide-react';

export interface CandidateShellProps {
  children: React.ReactNode;
  stepLabel?: string;
  maxWidthClass?: string;
  supportEmail?: string;
}

export function CandidateShell({
  children,
  stepLabel,
  maxWidthClass = 'max-w-[680px]',
  supportEmail,
}: CandidateShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <SignalBenchLogo variant="light" />
          <div className="flex items-center gap-3 shrink-0">
            {stepLabel && <StatusPill tone="info">{stepLabel}</StatusPill>}
            <span className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-[#64748B]">
              <Lock className="h-3.5 w-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
              Secure Exam Session
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:px-6">
        <div className={`w-full ${maxWidthClass}`}>{children}</div>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white/60 py-3 px-4 text-center text-xs text-[#64748B]">
        Powered by WelHire Test Labs Assessment Runtime
        {supportEmail ? ` · Candidate Support: ${supportEmail}` : ''}
      </footer>
    </div>
  );
}
