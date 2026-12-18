'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, SignalBenchLogo, StatusPill } from '@signalbench/ui';
import { ArrowRight, KeyRound, Sparkles } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api';

interface DemoInvitesResponse {
  invites: {
    combinedToken: string;
    codingOnlyToken: string;
    psychometricOnlyToken: string;
    expiredToken: string;
    submittedToken: string;
  };
  candidateEmails: {
    combined: string;
    codingOnly: string;
    psychometricOnly: string;
  };
}

export default function CandidatePortalHomePage() {
  const router = useRouter();
  const [tokenInput, setTokenInput] = useState('');
  const [demoData, setDemoData] = useState<DemoInvitesResponse | null>(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/dev/seed`, { method: 'POST' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.success && json.data?.invites) {
          setDemoData(json.data as DemoInvitesResponse);
        }
      })
      .catch(() => {
        // Ignore if dev routes are disabled in production
      });
  }, []);

  const handleGo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) return;
    router.push(`/assess/${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <SignalBenchLogo variant="light" />
          <StatusPill tone="info">Candidate Assessment Portal</StatusPill>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-12 space-y-8">
        <section className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2 text-[#1E296B]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-bold">Open Your Assessment Invitation</h1>
          </div>
          <p className="mt-2 text-sm text-[#475569]">
            Paste your unique invitation token from your email link to verify your identity and begin
            your scheduled assessment.
          </p>

          <form onSubmit={handleGo} className="mt-5 flex flex-col sm:flex-row gap-3">
            <label htmlFor="invite-token-input" className="sr-only">
              Invitation token
            </label>
            <input
              id="invite-token-input"
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste invitation token…"
              className="sb-focus-ring flex-1 h-10 rounded-[8px] border border-[#E2E8F0] px-3.5 text-sm font-mono text-[#0F172A] placeholder:text-[#94A3B8]"
            />
            <Button type="submit" variant="primary" size="md" disabled={!tokenInput.trim()}>
              Continue
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </section>

        {demoData && (
          <section className="rounded-[12px] border border-[#DDD6FE] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#6D5DFC]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Local Development Demo Invitations
                </h2>
              </div>
              <StatusPill tone="ai">Dev Mode</StatusPill>
            </div>
            <p className="mt-1.5 text-xs text-[#475569]">
              Launch any seeded candidate assessment scenario directly:
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => router.push(`/assess/${demoData.invites.combinedToken}`)}
                className="sb-focus-ring rounded-[8px] border border-[#E2E8F0] p-3.5 text-left hover:border-[#6D5DFC] hover:bg-[#F5F3FF]/40 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-[#1E296B]">Combined: Coding + WBPI-40</div>
                <div className="mt-1 text-[#64748B]">
                  Email: <span className="font-mono">{demoData.candidateEmails.combined}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => router.push(`/assess/${demoData.invites.codingOnlyToken}`)}
                className="sb-focus-ring rounded-[8px] border border-[#E2E8F0] p-3.5 text-left hover:border-[#6D5DFC] hover:bg-[#F5F3FF]/40 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-[#1E296B]">Coding Only (Cam + Screen)</div>
                <div className="mt-1 text-[#64748B]">
                  Email: <span className="font-mono">{demoData.candidateEmails.codingOnly}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => router.push(`/assess/${demoData.invites.psychometricOnlyToken}`)}
                className="sb-focus-ring rounded-[8px] border border-[#E2E8F0] p-3.5 text-left hover:border-[#6D5DFC] hover:bg-[#F5F3FF]/40 transition-colors cursor-pointer"
              >
                <div className="font-semibold text-[#1E296B]">Psychometric Only (WBPI-40)</div>
                <div className="mt-1 text-[#64748B]">
                  Email: <span className="font-mono">{demoData.candidateEmails.psychometricOnly}</span>
                </div>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => router.push(`/assess/${demoData.invites.expiredToken}`)}
                  className="sb-focus-ring flex-1 rounded-[8px] border border-[#E2E8F0] p-3 text-left hover:bg-[#FFFBEB] transition-colors cursor-pointer"
                >
                  <div className="font-semibold text-[#B45309]">Expired State</div>
                  <div className="mt-0.5 text-[#64748B]">410 Gate</div>
                </button>
                <button
                  type="button"
                  onClick={() => router.push(`/assess/${demoData.invites.submittedToken}`)}
                  className="sb-focus-ring flex-1 rounded-[8px] border border-[#E2E8F0] p-3 text-left hover:bg-[#ECFDF5] transition-colors cursor-pointer"
                >
                  <div className="font-semibold text-[#047857]">Submitted State</div>
                  <div className="mt-0.5 text-[#64748B]">409 Gate</div>
                </button>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
