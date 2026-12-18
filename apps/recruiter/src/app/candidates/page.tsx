'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Copy, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch, CANDIDATE_APP_URL } from '@/lib/api';

interface CandidateRow {
  campaign_candidate_id: string;
  campaign_id: string;
  campaign_title: string;
  job_title: string;
  candidate_number: string;
  full_name: string;
  email: string;
  years_of_experience: number;
  assigned_assessment_type: string;
  status: string;
  invite_url: string;
}

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTrack, setBulkTrack] = useState<'CODING' | 'PSYCHOMETRIC' | 'COMBINED'>('COMBINED');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fetchCandidates = async () => {
    const res = await apiFetch<{ candidates: CandidateRow[] }>('/api/v1/candidates');
    setCandidates(res.candidates ?? []);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ candidates: CandidateRow[] }>('/api/v1/candidates');
        if (active) setCandidates(res.candidates ?? []);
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

  const filtered = candidates.filter((c) => {
    if (typeFilter !== 'ALL' && c.assigned_assessment_type !== typeFilter) return false;
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.job_title.toLowerCase().includes(q) ||
        c.candidate_number.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const copyLink = async (url: string) => {
    const full = url.startsWith('http') ? url : `${CANDIDATE_APP_URL}${url}`;
    await navigator.clipboard.writeText(full).catch(() => undefined);
    setToast('Copied candidate invitation link');
  };

  const selectedRows = candidates.filter((c) => selectedIds.includes(c.campaign_candidate_id));
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.campaign_candidate_id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((c) => c.campaign_candidate_id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filtered.map((c) => c.campaign_candidate_id)]))
      );
    }
  };

  const toggleRow = (ccId: string) => {
    setSelectedIds((prev) =>
      prev.includes(ccId) ? prev.filter((id) => id !== ccId) : [...prev, ccId]
    );
  };

  const handleBulkAssign = async () => {
    if (selectedRows.length === 0) return;
    setBusy(true);
    try {
      const byCampaign = new Map<string, string[]>();
      for (const row of selectedRows) {
        const arr = byCampaign.get(row.campaign_id) ?? [];
        arr.push(row.campaign_candidate_id);
        byCampaign.set(row.campaign_id, arr);
      }
      await Promise.all(
        Array.from(byCampaign.entries()).map(([campId, ccIds]) =>
          apiFetch(`/api/v1/campaigns/${campId}/candidates/bulk-assign`, {
            method: 'PATCH',
            body: JSON.stringify({
              campaign_candidate_ids: ccIds,
              assigned_assessment_type: bulkTrack,
            }),
          })
        )
      );
      await fetchCandidates();
      setToast(`Updated ${selectedRows.length} candidate(s) to ${bulkTrack}`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Bulk assignment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkRemind = async () => {
    if (selectedRows.length === 0) return;
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        selectedRows.map((row) =>
          apiFetch<{ email_delivered?: boolean; email_error?: string }>(
            `/api/v1/campaigns/${row.campaign_id}/candidates/${row.campaign_candidate_id}/remind`,
            { method: 'POST' }
          )
        )
      );
      const delivered = results.filter(
        (r) => r.status === 'fulfilled' && r.value.email_delivered
      ).length;
      const failedErr = results.find(
        (r) => r.status === 'fulfilled' && !r.value.email_delivered
      );
      if (delivered === selectedRows.length) {
        setToast(`Sent reminder emails to ${delivered} candidate(s)`);
      } else {
        const msg =
          failedErr && failedErr.status === 'fulfilled' ? failedErr.value.email_error : undefined;
        setToast(
          `Delivered ${delivered}/${selectedRows.length} reminder email(s)${msg ? ` — ${msg}` : ' (check Settings -> Email delivery)'}`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBulkRemove = async () => {
    if (selectedRows.length === 0) return;
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        selectedRows.map((row) =>
          apiFetch(`/api/v1/campaigns/${row.campaign_id}/candidates/${row.campaign_candidate_id}`, {
            method: 'DELETE',
          })
        )
      );
      const removed = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.length - removed;
      setSelectedIds([]);
      await fetchCandidates();
      setToast(
        failed > 0
          ? `Removed ${removed} candidate(s); ${failed} skipped (already started)`
          : `Removed ${removed} candidate(s)`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <RecruiterShell
      breadcrumb="Candidates"
      title="Candidate management"
      subtitle="Search, filter, monitor invitation states, and launch candidate assessment previews."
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
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">All candidates</h2>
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
                className="h-9 rounded-[8px] border border-[#CBD5E1] pl-8 pr-3 text-xs focus:border-[#6D5DFC] focus:outline-none"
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

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
            >
              <option value="ALL">All statuses</option>
              <option value="INVITED">Invited</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="REPORT_READY">Report ready</option>
              <option value="EXPIRED">Expired</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C7D2FE] bg-[#EEF2FF] px-5 py-3 text-xs">
            <span className="font-semibold text-[#1E296B]">
              {selectedIds.length} candidate{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkTrack}
                onChange={(e) => setBulkTrack(e.target.value as any)}
                className="h-8 rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#334155]"
              >
                <option value="CODING">Coding only</option>
                <option value="PSYCHOMETRIC">Psychometric only</option>
                <option value="COMBINED">Both assessments</option>
              </select>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleBulkAssign()}
                disabled={busy}
              >
                Assign track
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleBulkRemind()}
                disabled={busy}
              >
                <Bell className="h-3.5 w-3.5" />
                Remind selected
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleBulkRemove()}
                disabled={busy}
                className="text-[#DC2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove selected
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds([])}
                disabled={busy}
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all filtered candidates"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 cursor-pointer rounded border-[#CBD5E1]"
                  />
                </th>
                <th className="px-5 py-3">Candidate</th>
                <th className="px-4 py-3">Job role</th>
                <th className="px-4 py-3">Assessment type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((c) => {
                const initials = c.full_name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                const isDone = ['SUBMITTED', 'COMPLETED', 'EVALUATING', 'REPORT_READY'].includes(
                  c.status
                );
                return (
                  <tr key={c.campaign_candidate_id} className="hover:bg-[#F8FAFC]/80">
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${c.full_name}`}
                        checked={selectedIds.includes(c.campaign_candidate_id)}
                        onChange={() => toggleRow(c.campaign_candidate_id)}
                        className="h-4 w-4 cursor-pointer rounded border-[#CBD5E1]"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-bold text-[#1E296B]">
                          {initials}
                        </span>
                        <div>
                          <p className="font-semibold text-[#0F172A]">
                            {c.full_name}{' '}
                            {c.candidate_number && (
                              <span className="font-mono text-xs text-[#64748B]">
                                ({c.candidate_number})
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {c.email} · {c.years_of_experience} yrs exp
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#0F172A]">{c.job_title}</p>
                      <p className="text-xs text-[#64748B]">{c.campaign_title}</p>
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
                            className="inline-flex items-center gap-1 rounded-[6px] bg-[#EEF2FF] px-2.5 py-1 text-[#1E296B] hover:bg-[#E0E7FF]"
                          >
                            Open report &rarr;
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
                        {!isDone && c.invite_url && (
                          <button
                            type="button"
                            onClick={() => void copyLink(c.invite_url)}
                            className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#0F172A]"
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
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#64748B]">
                    No candidates match your filters.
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
