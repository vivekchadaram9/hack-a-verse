'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Plus,
  Settings,
  Sparkles,
  Users,
  Webhook,
} from 'lucide-react';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch, CANDIDATE_APP_URL } from '@/lib/api';

interface CampaignRow {
  _id: string;
  title: string;
  assessment_type: string;
  candidate_count: number;
  completed_count: number;
  in_progress_count: number;
  status: string;
}

interface CandidateRow {
  campaign_candidate_id: string;
  campaign_id: string;
  campaign_title: string;
  job_title: string;
  full_name: string;
  email: string;
  assigned_assessment_type: string;
  status: string;
  invite_url: string;
}

export default function OverviewPage() {
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [campRes, candRes] = await Promise.all([
          apiFetch<{ campaigns: CampaignRow[] }>('/api/v1/campaigns'),
          apiFetch<{ candidates: CandidateRow[] }>('/api/v1/candidates'),
        ]);
        if (!active) return;
        setCampaigns(campRes.campaigns ?? []);
        setCandidates(candRes.candidates ?? []);
      } catch {
        // Redirect handled by RecruiterShell on 401
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const totalCampaigns = campaigns.length;
  const totalAssigned = candidates.length;
  const completedCount = candidates.filter((c) =>
    ['SUBMITTED', 'COMPLETED', 'REPORT_READY'].includes(c.status)
  ).length;
  const inProgressCount = candidates.filter((c) =>
    ['IN_PROGRESS', 'OTP_VERIFIED', 'EMAIL_VERIFIED', 'READY'].includes(c.status)
  ).length;

  const codingOnlyCount = candidates.filter((c) => c.assigned_assessment_type === 'CODING').length;
  const psychOnlyCount = candidates.filter(
    (c) => c.assigned_assessment_type === 'PSYCHOMETRIC'
  ).length;
  const bothCount = candidates.filter((c) => c.assigned_assessment_type === 'COMBINED').length;
  const distMax = Math.max(1, codingOnlyCount + psychOnlyCount + bothCount);

  const copyInvite = async (url: string) => {
    const full = url.startsWith('http') ? url : `${CANDIDATE_APP_URL}${url}`;
    await navigator.clipboard.writeText(full).catch(() => undefined);
    setToast('Copied candidate invitation link to clipboard');
  };

  return (
    <RecruiterShell
      breadcrumb="Overview"
      title="Assessment overview"
      subtitle="Monitor hiring campaigns, live candidate progress, and decoupled technical + behavioural reports."
      headerAction={
        <Link href="/campaigns/new">
          <Button variant="primary" size="md">
            <Plus className="h-4 w-4" />
            Create assessment
          </Button>
        </Link>
      }
      toastMessage={toast}
      onDismissToast={() => setToast(null)}
    >
      {/* Hero Banner */}
      <div
        className="mb-6 rounded-[14px] p-6 text-white shadow-sm"
        style={{
          background: 'linear-gradient(135deg, #1E296B 0%, #27378F 60%, #4338CA 100%)',
        }}
      >
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[#A7F3D0]" />
              WelHire Test Labs Workspace
            </span>
            <h2
              className="mt-3 text-xl font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display), "Plus Jakarta Sans", sans-serif' }}
            >
              From Job Description to Equivalent-Difficulty Assessments
            </h2>
            <p className="mt-1.5 text-sm text-indigo-100">
              Extract verified skills from any JD, generate sandbox-validated coding variants and
              WBPI-40 behavioural profiles, and stream signed webhook reports to your ATS.
            </p>
          </div>
          <Link href="/campaigns/new" className="shrink-0">
            <Button variant="accent" size="lg">
              <Plus className="h-4 w-4" />
              Create assessment
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Grid (4 Cards) */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Total campaigns</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#EEF2FF] text-[#1E296B]">
              <Briefcase className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[29px] font-bold leading-none text-[#0F172A] sb-tabular">
            {loading ? '—' : totalCampaigns}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">Multi-tenant scoped campaigns</p>
        </div>

        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Assigned candidates</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#F5F3FF] text-[#6D5DFC]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[29px] font-bold leading-none text-[#0F172A] sb-tabular">
            {loading ? '—' : totalAssigned}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">Across active &amp; scheduled rosters</p>
        </div>

        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Completed assessments</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#ECFDF5] text-[#059669]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[29px] font-bold leading-none text-[#0F172A] sb-tabular">
            {loading ? '—' : completedCount}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">Ready for evidence review</p>
        </div>

        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">In progress</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#FFFBEB] text-[#D97706]">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-[29px] font-bold leading-none text-[#0F172A] sb-tabular">
            {loading ? '—' : inProgressCount}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">OTP verified or active sessions</p>
        </div>
      </div>

      {/* Main Content: Recent Candidates + Distribution & Quick Actions */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
            <div>
              <h3 className="text-[15px] font-semibold text-[#0F172A]">Recent candidates</h3>
              <p className="text-xs text-[#64748B]">Latest assessment invitations and submissions</p>
            </div>
            <Link
              href="/candidates"
              className="text-xs font-semibold text-[#1E296B] hover:text-[#6D5DFC]"
            >
              View all →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
                <tr>
                  <th className="px-5 py-3">Candidate</th>
                  <th className="px-4 py-3">Job role</th>
                  <th className="px-4 py-3">Assessment type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {candidates.slice(0, 6).map((c) => {
                  const initials = c.full_name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const isDone = ['SUBMITTED', 'COMPLETED', 'REPORT_READY'].includes(c.status);
                  return (
                    <tr key={c.campaign_candidate_id} className="hover:bg-[#F8FAFC]/80">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-bold text-[#1E296B]">
                            {initials}
                          </span>
                          <div>
                            <p className="font-semibold text-[#0F172A]">{c.full_name}</p>
                            <p className="text-xs text-[#64748B]">{c.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-[#0F172A]">{c.job_title}</p>
                        <Link
                          href={`/campaigns/${c.campaign_id}`}
                          className="text-xs text-[#64748B] hover:text-[#1E296B] hover:underline"
                        >
                          {c.campaign_title}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <AssessmentTypeBadge type={c.assigned_assessment_type} />
                      </td>
                      <td className="px-4 py-3.5">
                        <WorkflowStatusPill status={c.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-3 text-xs font-semibold">
                          {isDone ? (
                            <Link
                              href={`/analysis/${c.campaign_candidate_id}`}
                              className="text-[#1E296B] hover:text-[#6D5DFC]"
                            >
                              View analysis
                            </Link>
                          ) : (
                            c.invite_url && (
                              <a
                                href={`${CANDIDATE_APP_URL}${c.invite_url}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#1E296B] hover:text-[#6D5DFC]"
                              >
                                Open test
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )
                          )}
                          {c.invite_url && (
                            <button
                              type="button"
                              onClick={() => void copyInvite(c.invite_url)}
                              className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                            >
                              <Copy className="h-3 w-3" />
                              Copy link
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && candidates.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-sm text-[#64748B]">
                      No candidates invited yet. Create a campaign to import candidates and dispatch invitations.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
            <h3 className="text-[15px] font-semibold text-[#0F172A]">Assessment distribution</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">Assignments by assessment track</p>

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-2 text-[#0F172A]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1E296B]" />
                    Coding only
                  </span>
                  <span className="sb-tabular text-[#475569]">{codingOnlyCount}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className="h-full rounded-full bg-[#1E296B]"
                    style={{ width: `${Math.round((codingOnlyCount / distMax) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-2 text-[#0F172A]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#6D5DFC]" />
                    Psychometric only
                  </span>
                  <span className="sb-tabular text-[#475569]">{psychOnlyCount}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className="h-full rounded-full bg-[#6D5DFC]"
                    style={{ width: `${Math.round((psychOnlyCount / distMax) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-2 text-[#0F172A]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                    Both assessments
                  </span>
                  <span className="sb-tabular text-[#475569]">{bothCount}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className="h-full rounded-full bg-[#10B981]"
                    style={{ width: `${Math.round((bothCount / distMax) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-5 shadow-xs">
            <h3 className="text-[15px] font-semibold text-[#0F172A]">Workspace setup</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Configure Nodemailer SMTP credentials for OTP/invite emails or register webhook endpoints.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Link href="/settings">
                <Button variant="secondary" size="sm">
                  <Settings className="h-3.5 w-3.5 text-[#1E296B]" />
                  Email &amp; Team Settings
                </Button>
              </Link>
              <Link href="/integrations">
                <Button variant="secondary" size="sm">
                  <Webhook className="h-3.5 w-3.5 text-[#6D5DFC]" />
                  API &amp; Webhooks
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </RecruiterShell>
  );
}
