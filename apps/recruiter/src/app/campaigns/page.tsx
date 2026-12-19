'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Plus, RotateCcw, Search } from 'lucide-react';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch } from '@/lib/api';

interface CampaignRow {
  _id: string;
  title: string;
  job_title?: string;
  department?: string;
  target_seniority: string;
  assessment_type: string;
  status: string;
  candidate_count: number;
  completed_count: number;
  scheduled_start_at?: string;
  scheduled_end_at?: string;
  created_at: string;
}

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ campaigns: CampaignRow[] }>('/api/v1/campaigns');
        if (active) setCampaigns(res.campaigns ?? []);
      } catch {
        // handled by shell
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = campaigns.filter((c) => {
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        c.title.toLowerCase().includes(q) ||
        (c.job_title ?? '').toLowerCase().includes(q) ||
        (c.department ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const lastDraft = campaigns.find((c) => c.status === 'DRAFT' || c.status === 'READY');

  return (
    <RecruiterShell
      breadcrumb="Campaigns"
      title="Campaigns"
      subtitle="Create, configure, schedule, and track multi-tenant assessment campaigns."
      headerAction={
        <div className="flex items-center gap-2.5">
          {lastDraft && (
            <Link href={`/campaigns/new?draft=${lastDraft._id}`}>
              <Button variant="secondary" size="md">
                <RotateCcw className="h-3.5 w-3.5" />
                Resume last draft
              </Button>
            </Link>
          )}
          <Link href="/campaigns/new">
            <Button variant="primary" size="md">
              <Plus className="h-4 w-4" />
              Create assessment
            </Button>
          </Link>
        </div>
      }
    >
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">Campaign list</h2>
            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-semibold text-[#475569] sb-tabular">
              {filtered.length} campaigns
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campaign or role…"
                className="h-9 rounded-[8px] border border-[#CBD5E1] pl-8 pr-3 text-xs focus:border-[#6D5DFC] focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155] focus:border-[#6D5DFC] focus:outline-none"
            >
              <option value="ALL">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PROCESSING">Processing</option>
              <option value="READY">Ready</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Campaign / Job title</th>
                <th className="px-4 py-3">Assessment type</th>
                <th className="px-4 py-3">Candidates</th>
                <th className="px-4 py-3">Completed</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3">Schedule</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((c) => (
                <tr key={c._id} className="hover:bg-[#F8FAFC]/80">
                  <td className="px-5 py-3.5">
                    <Link
                      href={`/campaigns/${c._id}`}
                      className="font-semibold text-[#1E296B] hover:text-[#6D5DFC]"
                    >
                      {c.title}
                    </Link>
                    <p className="text-xs text-[#64748B]">
                      {c.job_title || c.title} · {c.department || 'Engineering'} ({c.target_seniority})
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <AssessmentTypeBadge type={c.assessment_type} />
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-[#0F172A] sb-tabular">
                    {c.candidate_count}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-[#059669] sb-tabular">
                    {c.completed_count}
                  </td>
                  <td className="px-4 py-3.5">
                    <WorkflowStatusPill status={c.status} />
                  </td>
                  <td className="px-5 py-3.5 text-xs text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#94A3B8]" />
                      {c.scheduled_end_at
                        ? `Ends ${new Date(c.scheduled_end_at).toLocaleDateString()}`
                        : `Created ${new Date(c.created_at).toLocaleDateString()}`}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs font-semibold">
                    <div className="inline-flex items-center gap-3">
                      <Link
                        href={`/campaigns/${c._id}`}
                        className="text-[#1E296B] hover:text-[#6D5DFC] hover:underline"
                      >
                        Manage &amp; add candidates
                      </Link>
                      <Link
                        href={`/campaigns/new?draft=${c._id}`}
                        className="text-[#64748B] hover:text-[#0F172A] hover:underline"
                      >
                        Edit
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#64748B]">
                    No campaigns match your filters. Click &ldquo;Create assessment&rdquo; to launch one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </RecruiterShell>
  );
}
