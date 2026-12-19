'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { AssessmentType, formatLanguageLabel } from '@signalbench/contracts';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { apiFetch, CANDIDATE_APP_URL } from '@/lib/api';

type DetailTab = 'candidates' | 'questions' | 'reports' | 'skills';

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [detail, setDetail] = useState<any | null>(null);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<DetailTab>('candidates');
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  // Candidate filtering
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Inline Add Candidate panel
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [addMode, setAddMode] = useState<'manual' | 'excel'>('manual');
  const [manualNumber, setManualNumber] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualYoe, setManualYoe] = useState('');
  const [manualType, setManualType] = useState<AssessmentType>('COMBINED');
  const [sendInviteNow, setSendInviteNow] = useState(true);
  const [importPreview, setImportPreview] = useState<any | null>(null);

  const loadAll = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const [det, candRes, repRes] = await Promise.all([
        apiFetch<any>(`/api/v1/campaigns/${id}`),
        apiFetch<{ candidates: any[] }>(`/api/v1/campaigns/${id}/candidates`),
        apiFetch<{ reports: any[] }>(`/api/v1/campaigns/${id}/reports`).catch(() => ({
          reports: [],
        })),
      ]);
      setDetail(det);
      setCandidates(candRes.candidates ?? []);
      setReports(repRes.reports ?? []);
      if (det?.assessment?.assessment_type) {
        setManualType(det.assessment.assessment_type as AssessmentType);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaign details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const campaign = detail?.campaign ?? null;
  const assessment = detail?.assessment ?? null;
  const jd = detail?.job_description ?? null;
  const questions: any[] = detail?.questions ?? [];
  const assessmentLocked = Boolean(assessment?.is_locked);

  const completedCount = useMemo(
    () =>
      candidates.filter(
        (c) => c.status === 'REPORT_READY' || c.status === 'SUBMITTED'
      ).length,
    [candidates]
  );

  const unscheduledCandidates = useMemo(
    () => candidates.filter((c) => c.status === 'CREATED'),
    [candidates]
  );

  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          (c.full_name ?? '').toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q) ||
          (c.candidate_number ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [candidates, search, statusFilter]);

  const dispatchInvitesForIds = async (ccIds: string[]) => {
    if (ccIds.length === 0) return null;
    const defaultExpiry = campaign?.scheduled_end_at
      ? new Date(
          Math.max(new Date(campaign.scheduled_end_at).getTime(), Date.now() + 24 * 60 * 60 * 1000)
        ).toISOString()
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    return apiFetch<any>(`/api/v1/campaigns/${id}/schedule`, {
      method: 'POST',
      body: JSON.stringify({
        campaign_candidate_ids: ccIds,
        scheduled_start_at: new Date().toISOString(),
        expires_at: defaultExpiry,
        timezone: campaign?.timezone || 'Asia/Kolkata',
        candidate_instructions: campaign?.candidate_instructions || '',
      }),
    });
  };

  const handleAddManualCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !manualEmail.trim()) {
      setError('Candidate name and email are required.');
      return;
    }
    setError(null);
    setBusyLabel('Enrolling candidate…');
    try {
      const yoeNum = manualYoe === '' ? 0 : Math.max(0, Number(manualYoe));
      const numCode =
        manualNumber.trim() || `CAND${String(candidates.length + 1).padStart(3, '0')}`;

      const enrolledRes = await apiFetch<{ enrolled: Array<{ campaign_candidate_id: string }> }>(
        `/api/v1/campaigns/${id}/candidates/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({
            default_assessment_type: manualType,
            candidates: [
              {
                candidate_number: numCode,
                full_name: manualName.trim(),
                email: manualEmail.trim(),
                years_of_experience: yoeNum,
                assigned_assessment_type: manualType,
              },
            ],
          }),
        }
      );

      const addedIds = (enrolledRes.enrolled ?? []).map((x) => x.campaign_candidate_id);

      let deliverySummary = '';
      if (sendInviteNow && addedIds.length > 0) {
        setBusyLabel('Assigning variants & sending invitation email…');
        const sched = await dispatchInvitesForIds(addedIds);
        const deliv = sched?.email_delivery;
        if (deliv && deliv.failed > 0) {
          deliverySummary = ` (link ready; email warning: ${deliv.errors?.[0] ?? 'SMTP failed'})`;
        } else if (deliv && deliv.sent > 0) {
          deliverySummary = ' & invitation email sent';
        } else {
          deliverySummary = ' & invite link generated';
        }
      }

      setManualNumber('');
      setManualName('');
      setManualEmail('');
      setManualYoe('');
      await loadAll();
      setToast(`Added ${manualName.trim()}${deliverySummary}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add candidate');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSpreadsheetUpload = async (file: File) => {
    setError(null);
    setBusyLabel(`Validating ${file.name}…`);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const preview = await apiFetch<any>(`/api/v1/campaigns/${id}/candidates/import-preview`, {
        method: 'POST',
        body: fd,
        isMultipart: true,
      });
      setImportPreview(preview);
      setToast(
        `Validated ${preview.total_rows} rows: ${preview.valid_rows.length} valid, ${preview.invalid_rows.length} errors`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spreadsheet validation failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleConfirmSpreadsheetImport = async () => {
    if (!importPreview?.valid_rows?.length) return;
    setError(null);
    setBusyLabel('Importing validated candidates…');
    try {
      const enrolledRes = await apiFetch<{ enrolled: Array<{ campaign_candidate_id: string }> }>(
        `/api/v1/campaigns/${id}/candidates/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({
            default_assessment_type: manualType,
            candidates: importPreview.valid_rows.map((r: any) => ({
              candidate_number: r.candidate_number,
              full_name: r.full_name,
              email: r.email,
              years_of_experience: r.years_of_experience,
              assigned_assessment_type: manualType,
            })),
          }),
        }
      );

      const addedIds = (enrolledRes.enrolled ?? []).map((x) => x.campaign_candidate_id);
      if (sendInviteNow && addedIds.length > 0) {
        setBusyLabel('Assigning variants & sending invitation emails…');
        await dispatchInvitesForIds(addedIds);
      }

      setImportPreview(null);
      await loadAll();
      setToast(
        `Imported ${addedIds.length} candidate(s)${sendInviteNow ? ' and dispatched invites' : ''}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Candidate import failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const downloadTemplateCsv = () => {
    const csv = [
      'Candidate Number,Candidate Name,Email Address,Years of Experience',
      'CAND001,John Doe,john.doe@example.com,4',
      'CAND002,Jane Doe,jane.doe@example.com,6',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'welhire-test-labs-candidate-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleScheduleCandidates = async (ccIds: string[], label: string) => {
    if (ccIds.length === 0) return;
    setError(null);
    setBusyLabel('Generating invite links & dispatching emails…');
    try {
      const res = await dispatchInvitesForIds(ccIds);
      await loadAll();
      const deliv = res?.email_delivery;
      if (deliv?.failed > 0) {
        setToast(
          `${label} — link ready, but email failed: ${deliv.errors?.[0] ?? 'Check SMTP in Team & Settings'}`
        );
      } else {
        setToast(`${label} — invitations dispatched`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule candidate');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleChangeCandidateTrack = async (ccId: string, nextType: AssessmentType) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/campaigns/${id}/candidates/${ccId}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigned_assessment_type: nextType }),
      });
      await loadAll();
      setToast('Updated candidate assessment track');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assessment track');
    }
  };

  const handleRemind = async (ccId: string) => {
    setError(null);
    try {
      const res = await apiFetch<any>(`/api/v1/campaigns/${id}/candidates/${ccId}/remind`, {
        method: 'POST',
      });
      if (res.email_sent === false) {
        setToast(`Reminder noted (SMTP error: ${res.email_error ?? 'Check Team & Settings'})`);
      } else {
        setToast('Reminder email sent to candidate');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reminder');
    }
  };

  const handleCancelOrRemove = async (c: any) => {
    setError(null);
    try {
      if (c.status === 'CREATED') {
        await apiFetch(`/api/v1/campaigns/${id}/candidates/${c.campaign_candidate_id}`, {
          method: 'DELETE',
        });
        setToast(`Removed ${c.full_name} from campaign`);
      } else {
        await apiFetch(`/api/v1/campaigns/${id}/candidates/${c.campaign_candidate_id}/cancel`, {
          method: 'POST',
        });
        setToast(`Revoked invitation for ${c.full_name}`);
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const copyInviteLink = async (inviteUrl: string) => {
    const full = `${CANDIDATE_APP_URL}${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(full);
      setToast('Copied candidate invitation link');
    } catch {
      setToast(full);
    }
  };

  const handleArchiveToggle = async () => {
    if (!campaign) return;
    const nextStatus = campaign.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED';
    setError(null);
    try {
      await apiFetch(`/api/v1/campaigns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll();
      setToast(nextStatus === 'ARCHIVED' ? 'Campaign archived' : 'Campaign restored to active');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update campaign status');
    }
  };

  const handleLockAssessment = async () => {
    setError(null);
    setBusyLabel('Locking assessment version…');
    try {
      await apiFetch(`/api/v1/campaigns/${id}/assessment/lock`, { method: 'POST' });
      await loadAll();
      setToast('Assessment version locked');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock assessment');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRegenerateQuestion = async (qId: string) => {
    setError(null);
    setBusyLabel('Regenerating & validating replacement variant…');
    try {
      await apiFetch(`/api/v1/campaigns/${id}/questions/${qId}/regenerate`, {
        method: 'POST',
      });
      await loadAll();
      setToast('Regenerated & sandbox-validated question variant');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Question regeneration failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const skillsList: any[] = jd?.skills ?? [];
  const selectedSkills = skillsList.filter((s) => s.is_selected !== false);
  const allowedLangs: string[] = assessment?.configuration?.allowed_languages ?? [];

  return (
    <RecruiterShell
      breadcrumb={`Campaigns / ${campaign?.title ?? 'Campaign details'}`}
      title={campaign?.title ?? 'Loading campaign…'}
      subtitle={
        campaign
          ? `${campaign.job_title || campaign.title} · ${campaign.department || 'IT'} · ${campaign.target_seniority}`
          : 'Fetching campaign details, candidate roster, and reports'
      }
      headerAction={
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/campaigns">
            <Button variant="secondary" size="md">
              <ArrowLeft className="h-3.5 w-3.5" />
              All campaigns
            </Button>
          </Link>
          {campaign && (
            <Button variant="secondary" size="md" onClick={() => void handleArchiveToggle()}>
              <Archive className="h-3.5 w-3.5" />
              {campaign.status === 'ARCHIVED' ? 'Restore campaign' : 'Archive campaign'}
            </Button>
          )}
          <Link href={`/campaigns/new?draft=${id}`}>
            <Button variant="secondary" size="md">
              <Pencil className="h-3.5 w-3.5" />
              Edit in wizard
            </Button>
          </Link>
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              setTab('candidates');
              setAddPanelOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" />
            Add candidates
          </Button>
        </div>
      }
    >
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-[10px] bg-[#0F172A] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-2 text-slate-400 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {busyLabel && (
        <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-[#DDD6FE] bg-[#F5F3FF] px-4 py-2.5 text-xs font-medium text-[#5B21B6]">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>{busyLabel}</span>
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#64748B]">Campaign status</p>
          <div className="mt-2">
            {campaign ? <WorkflowStatusPill status={campaign.status} /> : <span>—</span>}
          </div>
        </div>
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#64748B]">Enrolled candidates</p>
          <p className="mt-1.5 text-2xl font-bold text-[#0F172A] sb-tabular">
            {candidates.length}
          </p>
        </div>
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#64748B]">Completed reports</p>
          <p className="mt-1.5 text-2xl font-bold text-[#059669] sb-tabular">{completedCount}</p>
        </div>
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-xs flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Assessment lock</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#047857]">
              <Lock className="h-3.5 w-3.5" />
              {assessmentLocked ? 'Locked & Approved' : 'Editable Draft'}
            </p>
          </div>
          {!assessmentLocked && questions.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => void handleLockAssessment()}>
              Lock
            </Button>
          )}
        </div>
      </div>

      {/* Main Card with Tabs */}
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 pt-3">
          <div className="flex flex-wrap gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setTab('candidates')}
              className={`border-b-2 pb-3 transition-colors cursor-pointer ${
                tab === 'candidates'
                  ? 'border-[#1E296B] text-[#1E296B]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Candidates &amp; Monitoring ({candidates.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('questions')}
              className={`border-b-2 pb-3 transition-colors cursor-pointer ${
                tab === 'questions'
                  ? 'border-[#1E296B] text-[#1E296B]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Questions &amp; Variants ({questions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`border-b-2 pb-3 transition-colors cursor-pointer ${
                tab === 'reports'
                  ? 'border-[#1E296B] text-[#1E296B]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Reports ({reports.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('skills')}
              className={`border-b-2 pb-3 transition-colors cursor-pointer ${
                tab === 'skills'
                  ? 'border-[#1E296B] text-[#1E296B]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              JD &amp; Skills ({selectedSkills.length})
            </button>
          </div>
        </div>

        {/* TAB 1: CANDIDATES & MONITORING */}
        {tab === 'candidates' && (
          <div className="p-5 space-y-5">
            {/* Quick Add Candidate Panel */}
            {addPanelOpen && (
              <div className="rounded-[12px] border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setAddMode('manual')}
                      className={`border-b-2 pb-1.5 cursor-pointer ${
                        addMode === 'manual'
                          ? 'border-[#1E296B] text-[#1E296B]'
                          : 'border-transparent text-[#64748B]'
                      }`}
                    >
                      Manual entry
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('excel')}
                      className={`border-b-2 pb-1.5 cursor-pointer ${
                        addMode === 'excel'
                          ? 'border-[#1E296B] text-[#1E296B]'
                          : 'border-transparent text-[#64748B]'
                      }`}
                    >
                      Excel / CSV import
                    </button>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#334155]">
                      <input
                        type="checkbox"
                        checked={sendInviteNow}
                        onChange={(e) => setSendInviteNow(e.target.checked)}
                        className="accent-[#1E296B]"
                      />
                      Send invitation email immediately
                    </label>
                    <button
                      type="button"
                      onClick={() => setAddPanelOpen(false)}
                      className="text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {addMode === 'manual' ? (
                  <form
                    onSubmit={handleAddManualCandidate}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-6 sm:items-end"
                  >
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                        Candidate number
                      </label>
                      <input
                        type="text"
                        value={manualNumber}
                        onChange={(e) => setManualNumber(e.target.value)}
                        placeholder={`CAND${String(candidates.length + 1).padStart(3, '0')}`}
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                        Candidate name *
                      </label>
                      <input
                        type="text"
                        required
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Jane Doe"
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                        Email address *
                      </label>
                      <input
                        type="email"
                        required
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="jane@company.com"
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                        Experience (yrs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={manualYoe}
                        onChange={(e) => setManualYoe(e.target.value)}
                        placeholder="e.g. 4"
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-xs sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#334155]">
                        Assessment track
                      </label>
                      <select
                        value={manualType}
                        onChange={(e) => setManualType(e.target.value as AssessmentType)}
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs"
                      >
                        <option value="COMBINED">Both assessments</option>
                        <option value="CODING">Coding only</option>
                        <option value="PSYCHOMETRIC">Psychometric only</option>
                      </select>
                    </div>
                    <Button type="submit" variant="primary" size="md" className="whitespace-nowrap">
                      <Plus className="h-3.5 w-3.5" />
                      {sendInviteNow ? 'Add & invite' : 'Add candidate'}
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-dashed border-[#94A3B8] bg-white px-4 py-2 text-xs font-semibold text-[#1E296B] hover:border-[#6D5DFC]">
                        <Upload className="h-3.5 w-3.5" />
                        Upload .xlsx or .csv roster
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleSpreadsheetUpload(file);
                          }}
                        />
                      </label>
                      <Button variant="secondary" size="sm" onClick={downloadTemplateCsv}>
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Download CSV template
                      </Button>
                    </div>

                    {importPreview && (
                      <div className="rounded-[8px] border border-[#E2E8F0] bg-white p-3 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#0F172A]">
                            Preview: {importPreview.valid_rows?.length ?? 0} valid ·{' '}
                            {importPreview.invalid_rows?.length ?? 0} invalid rows
                          </span>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!importPreview.valid_rows?.length}
                            onClick={() => void handleConfirmSpreadsheetImport()}
                          >
                            Confirm &amp; enroll ({importPreview.valid_rows?.length ?? 0})
                          </Button>
                        </div>
                        {importPreview.invalid_rows?.length > 0 && (
                          <div className="rounded bg-[#FEF2F2] p-2 text-[11px] text-[#991B1B] max-h-24 overflow-y-auto">
                            {importPreview.invalid_rows.slice(0, 5).map((r: any, idx: number) => (
                              <p key={idx}>
                                Row {r.row_number}: {r.errors?.join(', ')}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Filter & Bulk Invite Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter candidates…"
                    className="h-9 rounded-[8px] border border-[#CBD5E1] pl-8 pr-3 text-xs focus:border-[#6D5DFC] focus:outline-none"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#334155]"
                >
                  <option value="ALL">All statuses</option>
                  <option value="CREATED">Created (uninvited)</option>
                  <option value="INVITED">Invited</option>
                  <option value="EMAIL_VERIFIED">Email verified</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="REPORT_READY">Report ready</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="REVOKED">Revoked</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                {unscheduledCandidates.length > 0 && (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() =>
                      void handleScheduleCandidates(
                        unscheduledCandidates.map((c) => c.campaign_candidate_id),
                        `Sent invites to ${unscheduledCandidates.length} pending candidate(s)`
                      )
                    }
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send invites ({unscheduledCandidates.length})
                  </Button>
                )}
                {!addPanelOpen && (
                  <Button variant="secondary" size="sm" onClick={() => setAddPanelOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Add candidate
                  </Button>
                )}
              </div>
            </div>

            {/* Candidate Roster Table */}
            <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Assessment type</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Variants</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredCandidates.map((c) => {
                    const isFinished = c.status === 'REPORT_READY' || c.status === 'SUBMITTED';
                    const isStarted =
                      c.status === 'IN_PROGRESS' ||
                      c.status === 'SUBMITTED' ||
                      c.status === 'REPORT_READY';
                    return (
                      <tr key={c.campaign_candidate_id} className="hover:bg-[#F8FAFC]/80">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">
                            {c.full_name}{' '}
                            <span className="font-mono text-xs font-normal text-[#64748B]">
                              ({c.candidate_number})
                            </span>
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {c.email} · {c.years_of_experience ?? 0} yrs
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {isStarted ? (
                            <AssessmentTypeBadge type={c.assigned_assessment_type} />
                          ) : (
                            <select
                              value={c.assigned_assessment_type}
                              onChange={(e) =>
                                void handleChangeCandidateTrack(
                                  c.campaign_candidate_id,
                                  e.target.value as AssessmentType
                                )
                              }
                              className="rounded-[6px] border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-semibold text-[#334155]"
                            >
                              <option value="COMBINED">Both assessments</option>
                              <option value="CODING">Coding only</option>
                              <option value="PSYCHOMETRIC">Psychometric only</option>
                            </select>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <WorkflowStatusPill status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-[#475569] sb-tabular">
                          {c.assigned_assessment_type === 'PSYCHOMETRIC'
                            ? 'WBPI-40'
                            : `${c.assigned_question_ids?.length ?? 0} assigned`}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-3 text-xs font-semibold">
                            {isFinished ? (
                              <Link
                                href={`/analysis/${c.campaign_candidate_id}`}
                                className="inline-flex items-center gap-1 rounded-[6px] bg-[#1E296B] px-3 py-1.5 text-white hover:bg-[#172154]"
                              >
                                Open report
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : c.status === 'CREATED' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleScheduleCandidates(
                                      [c.campaign_candidate_id],
                                      `Invited ${c.full_name}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[#1E296B] hover:text-[#6D5DFC] cursor-pointer"
                                >
                                  <Send className="h-3 w-3" />
                                  Send invite
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCancelOrRemove(c)}
                                  className="inline-flex items-center gap-1 text-[#DC2626] hover:underline cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Remove
                                </button>
                              </>
                            ) : (
                              <>
                                {c.invite_url && (
                                  <>
                                    <a
                                      href={`${CANDIDATE_APP_URL}${c.invite_url}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[#1E296B] hover:text-[#6D5DFC]"
                                    >
                                      Open test
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => void copyInviteLink(c.invite_url)}
                                      className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                                    >
                                      <Copy className="h-3 w-3" />
                                      Copy
                                    </button>
                                  </>
                                )}
                                {c.status !== 'REVOKED' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleRemind(c.campaign_candidate_id)}
                                      className="inline-flex items-center gap-1 text-[#6D5DFC] hover:underline cursor-pointer"
                                    >
                                      <Bell className="h-3 w-3" />
                                      Remind
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleCancelOrRemove(c)}
                                      className="inline-flex items-center gap-1 text-[#DC2626] hover:underline cursor-pointer"
                                    >
                                      <XCircle className="h-3 w-3" />
                                      Revoke
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {!loading && filteredCandidates.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-sm text-[#64748B]">
                        No candidates found in this campaign yet. Click &ldquo;Add candidates&rdquo;
                        above to enroll and invite candidates.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: QUESTIONS & VARIANTS */}
        {tab === 'questions' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-[#334155]">
              <span>
                <strong>Track:</strong> {assessment?.assessment_type ?? campaign?.assessment_type ?? 'COMBINED'} ·{' '}
                <strong>Languages:</strong>{' '}
                {allowedLangs.length > 0
                  ? allowedLangs.map(formatLanguageLabel).join(', ')
                  : 'N/A'}
              </span>
              <Link href={`/campaigns/new?draft=${id}`} className="font-semibold text-[#1E296B] hover:underline">
                Configure in wizard &rarr;
              </Link>
            </div>

            {questions.length > 0 ? (
              <div className="space-y-4">
                {questions.map((q) => (
                  <div
                    key={q._id}
                    className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#1E296B] px-2 py-0.5 text-[10px] font-bold text-white">
                            Slot {q.display_order} · Variant {q.variant_group}
                          </span>
                          <h4 className="text-sm font-bold text-[#0F172A]">{q.title}</h4>
                          <WorkflowStatusPill status={q.difficulty} />
                          {q.reference_validated ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                              <CheckCircle2 className="h-3 w-3" />
                              Sandbox validated ({q.reference_validation_summary?.passed}/
                              {q.reference_validation_summary?.total})
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                              Needs validation
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#475569]">{q.expected_complexity}</p>
                      </div>
                      {!assessmentLocked && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleRegenerateQuestion(q._id)}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Regenerate
                        </Button>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-[#334155]">{q.prompt_markdown}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#64748B]">
                No coding questions generated yet for this campaign. Use &ldquo;Edit in wizard&rdquo;
                to generate and validate coding variants, or they will auto-generate when scheduling.
              </p>
            )}
          </div>
        )}

        {/* TAB 3: REPORTS */}
        {tab === 'reports' && (
          <div className="p-5">
            {reports.length > 0 ? (
              <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3">Candidate</th>
                      <th className="px-4 py-3">Track</th>
                      <th className="px-4 py-3">Coding score</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Decision</th>
                      <th className="px-4 py-3 text-right">Analysis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {reports.map((r) => (
                      <tr key={r._id ?? r.campaign_candidate_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">{r.full_name}</p>
                          <p className="text-xs text-[#64748B]">{r.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <AssessmentTypeBadge type={r.assigned_assessment_type} />
                        </td>
                        <td className="px-4 py-3 font-bold text-[#1E296B] sb-tabular">
                          {r.coding_score_pct !== null && r.coding_score_pct !== undefined
                            ? `${Math.round(r.coding_score_pct)}%`
                            : 'N/A'}
                        </td>
                        <td className="px-4 py-3">
                          <WorkflowStatusPill
                            status={r.proctoring_summary?.integrity_signal ?? 'CLEAN'}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <WorkflowStatusPill status={r.shortlist_status ?? 'UNREVIEWED'} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/analysis/${r.campaign_candidate_id}`}
                            className="inline-flex items-center gap-1 rounded-[6px] bg-[#1E296B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172154]"
                          >
                            Open report
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-[#64748B]">
                No completed candidate reports yet. Reports appear automatically once candidates
                submit their assessments.
              </p>
            )}
          </div>
        )}

        {/* TAB 4: JD & SKILLS */}
        {tab === 'skills' && (
          <div className="p-5 space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Selected skills ({selectedSkills.length})
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {selectedSkills.map((s: any, idx: number) => (
                  <span
                    key={s.skill_id ?? `${s.name}-${idx}`}
                    className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#334155]"
                  >
                    {s.name} · {s.importance} ({s.weightage ?? 0}%)
                  </span>
                ))}
                {selectedSkills.length === 0 && (
                  <span className="text-xs text-[#64748B]">No skills configured yet.</span>
                )}
              </div>
            </div>

            {jd?.raw_text && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Job description
                </h3>
                <pre className="mt-2 whitespace-pre-wrap rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 font-sans text-xs leading-relaxed text-[#334155]">
                  {jd.raw_text}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </RecruiterShell>
  );
}
