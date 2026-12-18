'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Search } from 'lucide-react';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch } from '@/lib/api';

interface ReportListRow {
  report_id: string;
  campaign_candidate_id: string;
  campaign_id: string;
  campaign_title: string;
  job_title: string;
  candidate_number: string;
  full_name: string;
  email: string;
  years_of_experience: number;
  assigned_assessment_type: string;
  coding_score_pct: number | null;
  psychometric_items_answered: number | null;
  psychometric_items_total: number | null;
  integrity_signal: string;
  shortlist_status: string;
  generated_at: string;
}

export default function AnalysisListPage() {
  const [reports, setReports] = useState<ReportListRow[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ reports: ReportListRow[] }>('/api/v1/reports');
        if (active) setReports(res.reports ?? []);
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

  const filtered = reports.filter((r) => {
    if (typeFilter !== 'ALL' && r.assigned_assessment_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.job_title.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <RecruiterShell
      breadcrumb="Analysis"
      title="Assessment analysis"
      subtitle="Inspect objective coding execution evidence separately from non-diagnostic workplace behavioural profiles."
    >
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">Completed assessments</h2>
            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-semibold text-[#475569] sb-tabular">
              {filtered.length} records
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search candidate or role…"
                className="h-9 rounded-[8px] border border-[#CBD5E1] pl-8 pr-3 text-xs"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
            >
              <option value="ALL">All assessment types</option>
              <option value="CODING">Coding only</option>
              <option value="PSYCHOMETRIC">Psychometric only</option>
              <option value="COMBINED">Both assessments</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Candidate</th>
                <th className="px-4 py-3">Role / Campaign</th>
                <th className="px-4 py-3">Track</th>
                <th className="px-4 py-3">Coding %</th>
                <th className="px-4 py-3">WBPI-40</th>
                <th className="px-4 py-3">Review status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((r) => (
                <tr key={r.report_id} className="hover:bg-[#F8FAFC]/80">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-[#0F172A]">{r.full_name}</p>
                    <p className="text-xs text-[#64748B]">
                      {r.email} · {r.years_of_experience} yrs
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-[#0F172A]">{r.job_title}</p>
                    <p className="text-xs text-[#64748B]">{r.campaign_title}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <AssessmentTypeBadge type={r.assigned_assessment_type} />
                  </td>
                  <td className="px-4 py-3.5 font-bold text-[#1E296B] sb-tabular">
                    {r.coding_score_pct !== null ? `${r.coding_score_pct}%` : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#475569] sb-tabular">
                    {r.psychometric_items_answered !== null
                      ? `${r.psychometric_items_answered}/${r.psychometric_items_total ?? 40}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3.5">
                    <WorkflowStatusPill status={r.shortlist_status} />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link
                      href={`/analysis/${r.campaign_candidate_id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E296B] hover:text-[#6D5DFC]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      View analysis
                    </Link>
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[#64748B]">
                    No completed assessments yet.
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
