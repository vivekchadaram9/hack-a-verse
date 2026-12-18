'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Mic,
  Printer,
  ShieldAlert,
  Sparkles,
  Video,
} from 'lucide-react';
import { formatLanguageLabel } from '@signalbench/contracts';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { API_BASE_URL, apiFetch, getAuthSession } from '@/lib/api';

function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const duration = 650;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <>
      {display}
      {suffix}
    </>
  );
}

function AnimatedProgressBar({
  targetPct,
  colorClass,
  heightClass = 'h-2',
  delayMs = 80,
}: {
  targetPct: number;
  colorClass: string;
  heightClass?: string;
  delayMs?: number;
}) {
  const [mountedWidth, setMountedWidth] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => {
      setMountedWidth(Math.max(0, Math.min(100, targetPct)));
    }, delayMs);
    return () => clearTimeout(id);
  }, [targetPct, delayMs]);

  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-full bg-[#E2E8F0]`}>
      <div
        className={`h-full rounded-full ${colorClass} transition-all duration-700 ease-out`}
        style={{ width: `${mountedWidth}%` }}
      />
    </div>
  );
}

const DIMENSION_FULL_LABELS: Record<string, string> = {
  DOM: 'Assertiveness & Direction',
  EXT: 'Social Interaction & Expression',
  PAT: 'Pace & Tempo Preference',
  FRM: 'Structure & Process Orientation',
  DEC: 'Decision-Making Style',
  ADP: 'Adaptability & Change Comfort',
  LED: 'Ownership & Leadership Tendency',
  COL: 'Collaboration & Alignment',
};

function InteractivePsychometricRadar({ dimensions }: { dimensions: any[] }) {
  const [progress, setProgress] = useState(0);
  const [hoveredDim, setHoveredDim] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setProgress(1), 80);
    return () => clearTimeout(id);
  }, [dimensions]);

  if (dimensions.length === 0) return null;

  const width = 660;
  const height = 390;
  const cx = width / 2;
  const cy = height / 2;
  const maxR = 112;
  const count = dimensions.length;

  const coordsFor = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      x: cx + cos * maxR * ratio,
      y: cy + sin * maxR * ratio,
      cos,
      sin,
    };
  };

  const polygonPoints = dimensions
    .map((d, i) => {
      const r = ((d.score ?? 0) / 100) * progress;
      const p = coordsFor(i, r);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const hovered = dimensions.find((d) => d.dimension === hoveredDim) ?? null;

  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col items-center gap-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[660px] overflow-visible">
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <polygon
            key={ring}
            points={dimensions
              .map((_, i) => {
                const p = coordsFor(i, ring);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ')}
            fill="none"
            stroke="#CBD5E1"
            strokeDasharray={ring < 1 ? '3 3' : undefined}
            strokeWidth={1}
          />
        ))}
        {[25, 50, 75, 100].map((tick) => (
          <text
            key={tick}
            x={cx + 4}
            y={cy - (maxR * tick) / 100 + 3}
            className="fill-[#94A3B8] text-[9px] font-medium pointer-events-none select-none"
          >
            {tick}
          </text>
        ))}

        {dimensions.map((d, i) => {
          const outer = coordsFor(i, 1);
          const labelPos = coordsFor(i, 1.24);
          const isVerticalCenter = Math.abs(outer.cos) < 0.2;
          const textAnchor: 'middle' | 'start' | 'end' = isVerticalCenter
            ? 'middle'
            : outer.cos > 0
              ? 'start'
              : 'end';
          const yOffset = isVerticalCenter ? (outer.sin < 0 ? -10 : 12) : 0;
          const fullName = d.label || DIMENSION_FULL_LABELS[d.dimension] || d.dimension;
          const isActive = hoveredDim === d.dimension;

          return (
            <g
              key={d.dimension}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredDim(d.dimension)}
              onMouseLeave={() => setHoveredDim(null)}
              onClick={() =>
                setHoveredDim((prev) => (prev === d.dimension ? null : d.dimension))
              }
            >
              <title>
                {`${fullName} (${d.dimension}): ${d.score ?? 0}/100 (${d.band}) — ${
                  d.pole_description ?? ''
                }`}
              </title>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={isActive ? '#6D5DFC' : '#CBD5E1'}
                strokeWidth={isActive ? 2 : 1}
                className="transition-colors duration-150"
              />
              <text
                x={labelPos.x}
                y={labelPos.y + yOffset}
                textAnchor={textAnchor}
                dominantBaseline="middle"
                className={`text-[11px] transition-colors duration-150 select-none ${
                  isActive ? 'fill-[#1E296B] font-bold' : 'fill-[#334155] font-semibold'
                }`}
              >
                <tspan>{fullName}</tspan>
                <tspan
                  x={labelPos.x}
                  dy="14"
                  className={`text-[10px] font-medium ${
                    isActive ? 'fill-[#6D5DFC]' : 'fill-[#64748B]'
                  }`}
                >
                  {d.score ?? 0}/100 · {d.band === 'NOT_ANSWERED' ? 'Not answered' : d.band}
                </tspan>
              </text>
            </g>
          );
        })}

        <polygon
          points={polygonPoints}
          fill="rgba(109, 93, 252, 0.22)"
          stroke="#6D5DFC"
          strokeWidth={2}
          className="transition-all duration-700 ease-out pointer-events-none"
        />

        {dimensions.map((d, i) => {
          const p = coordsFor(i, ((d.score ?? 0) / 100) * progress);
          const fullName = d.label || DIMENSION_FULL_LABELS[d.dimension] || d.dimension;
          const active = hoveredDim === d.dimension;
          return (
            <g
              key={d.dimension}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredDim(d.dimension)}
              onMouseLeave={() => setHoveredDim(null)}
              onClick={() =>
                setHoveredDim((prev) => (prev === d.dimension ? null : d.dimension))
              }
            >
              <title>
                {`${fullName} (${d.dimension}): ${d.score ?? 0}/100 (${d.band}) — ${
                  d.pole_description ?? ''
                }`}
              </title>
              <circle cx={p.x} cy={p.y} r={12} fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 6.5 : 4.5}
                fill={active ? '#1E296B' : '#6D5DFC'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
                className="transition-all duration-200"
              />
            </g>
          );
        })}
      </svg>

      <div className="w-full rounded-[8px] border border-[#E2E8F0] bg-white px-4 py-2.5 text-center text-xs text-[#334155] min-h-[42px] flex items-center justify-center">
        {hovered ? (
          <span>
            <strong className="text-[#1E296B]">
              {hovered.label || DIMENSION_FULL_LABELS[hovered.dimension] || hovered.dimension}
            </strong>{' '}
            <span className="text-[#64748B]">({hovered.dimension})</span>:{' '}
            <strong>{hovered.score ?? 0}/100</strong> ({hovered.band === 'NOT_ANSWERED' ? 'Not answered' : hovered.band}) —{' '}
            {hovered.pole_description}
          </span>
        ) : (
          <span className="text-[#64748B]">
            Hover or click any dimension label or vertex on the radar chart to inspect behavioural detail.
          </span>
        )}
      </div>
    </div>
  );
}

function InteractiveCodingChart({ problems }: { problems: any[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (!problems.length) return null;

  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-[#0F172A]">Test-Case Execution Graph</span>
        <span className="text-[#64748B]">Hover a problem bar for breakdown</span>
      </div>
      <div className="space-y-2.5">
        {problems.map((p, idx) => {
          const pct = p.total_cases > 0 ? Math.round((p.passed_cases / p.total_cases) * 100) : 0;
          const active = hoveredIdx === idx;
          return (
            <div
              key={p.question_id}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`rounded-[8px] border p-2.5 transition-all cursor-pointer ${
                active ? 'border-[#6D5DFC] bg-white shadow-xs' : 'border-[#E2E8F0] bg-white/80'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-[#0F172A]">
                  P{idx + 1}. {p.title}
                </span>
                <span className="text-[#1E296B] sb-tabular">
                  {p.passed_cases}/{p.total_cases} ({pct}%)
                </span>
              </div>
              <AnimatedProgressBar
                targetPct={pct}
                colorClass={pct >= 75 ? 'bg-[#10B981]' : pct >= 40 ? 'bg-[#F59E0B]' : 'bg-[#EF4444]'}
                heightClass="h-2.5"
                delayMs={100 + idx * 80}
              />
              {active && (
                <p className="mt-1.5 text-[11px] text-[#475569] sb-tabular">
                  Public: {p.public_passed ?? 0}/{p.public_total ?? 0} · Hidden: {p.hidden_passed ?? 0}/
                  {p.hidden_total ?? 0} · Avg time: {p.execution_time_ms ?? 0} ms
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatDurationClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function RecordingPlaybackCard({ rec }: { rec: any }) {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [knownDuration, setKnownDuration] = useState<number>(rec.duration_seconds ?? 0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const loadRecording = async () => {
    if (!rec.download_url) return;
    setLoading(true);
    setErrMsg(null);
    try {
      const { token } = getAuthSession();
      const res = await fetch(`${API_BASE_URL}${rec.download_url}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      setMediaUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
    } catch (e) {
      setErrMsg((e as Error).message || 'Failed to load recording');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecording();
    return () => {
      setMediaUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.download_url]);

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    video.playbackRate = playbackRate;
    if (video.duration === Infinity || Number.isNaN(video.duration)) {
      video.currentTime = 1e101;
      const onTimeUpdate = () => {
        video.removeEventListener('timeupdate', onTimeUpdate);
        if (Number.isFinite(video.duration) && video.duration > 0) {
          setKnownDuration(video.duration);
        }
        video.currentTime = 0;
      };
      video.addEventListener('timeupdate', onTimeUpdate);
    } else if (Number.isFinite(video.duration) && video.duration > 0) {
      setKnownDuration(video.duration);
    }
  };

  const skipSeconds = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const maxD = Number.isFinite(video.duration) ? video.duration : knownDuration;
    const target = Math.max(0, Math.min(maxD || Infinity, video.currentTime + delta));
    video.currentTime = target;
  };

  const changeRate = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  return (
    <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
          <Video className="h-4 w-4 text-[#1E296B]" />
          <span>{rec.stream_type.replace('_', ' + ')}</span>
          <span className="rounded bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-mono text-[#1E296B]">
            {rec.storage_provider}
          </span>
        </div>
        <span className="text-[#64748B] sb-tabular">
          {Math.max(1, Math.round((rec.size_bytes ?? 0) / 1024))} KB ·{' '}
          {formatDurationClock(knownDuration || rec.duration_seconds || 0)}
        </span>
      </div>
      {mediaUrl ? (
        <div className="space-y-2">
          <video
            ref={videoRef}
            controls
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            src={mediaUrl}
            className="w-full max-h-64 rounded-[8px] bg-[#0B1020]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => skipSeconds(-10)}
                className="rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                -10s
              </button>
              <button
                type="button"
                onClick={() => skipSeconds(10)}
                className="rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                +10s
              </button>
              {[1, 1.5, 2].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => changeRate(r)}
                  className={`rounded-[6px] border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                    playbackRate === r
                      ? 'border-[#1E296B] bg-[#EEF2FF] text-[#1E296B]'
                      : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>
            <a
              href={mediaUrl}
              download={`${rec.stream_type.toLowerCase()}.webm`}
              className="inline-flex items-center gap-1 font-semibold text-[#1E296B] hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download recording (.webm)
            </a>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-[#64748B] truncate">{rec.blob_path}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadRecording()} disabled={loading}>
            {loading ? 'Loading…' : 'Load & play'}
          </Button>
        </div>
      )}
      {errMsg && <p className="text-[#DC2626]">{errMsg}</p>}
    </div>
  );
}

export default function CandidateReportDetailPage() {
  const params = useParams<{ ccId: string }>();
  const ccId = params.ccId;
  const [report, setReport] = useState<any | null>(null);
  const [proctorEvents, setProctorEvents] = useState<any[]>([]);
  const [tab, setTab] = useState<'overview' | 'coding' | 'psychometric' | 'proctoring'>('overview');
  const [shortlistStatus, setShortlistStatus] = useState('UNREVIEWED');
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rep = await apiFetch<any>(`/api/v1/reports/${ccId}`);
        if (!active) return;
        setReport(rep);
        setShortlistStatus(rep.shortlist_status ?? 'UNREVIEWED');
        setReviewerNotes(rep.reviewer_notes ?? '');
        if (rep.campaign?.campaign_id) {
          const proc = await apiFetch<{ events: any[] }>(
            `/api/v1/campaigns/${rep.campaign.campaign_id}/proctoring/${ccId}`
          );
          if (active) setProctorEvents(proc.events ?? []);
        }
      } catch {
        // handled gracefully
      }
    })();
    return () => {
      active = false;
    };
  }, [ccId]);

  const saveReview = async () => {
    if (!report?.campaign?.campaign_id) return;
    await apiFetch(`/api/v1/campaigns/${report.campaign.campaign_id}/reports/${ccId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        shortlist_status: shortlistStatus,
        reviewer_notes: reviewerNotes,
      }),
    });
    setToast('Saved reviewer decision & notes');
  };

  const exportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `welhire-test-labs-report-${ccId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resolveProctoringEvent = async (
    eventId: string,
    resolution: 'DISMISSED' | 'NOTED' | 'ESCALATED'
  ) => {
    if (!report?.campaign?.campaign_id) return;
    try {
      await apiFetch(
        `/api/v1/campaigns/${report.campaign.campaign_id}/proctoring/events/${eventId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ reviewer_resolution: resolution }),
        }
      );
      setProctorEvents((prev) =>
        prev.map((ev) =>
          ev._id === eventId ? { ...ev, reviewer_resolution: resolution } : ev
        )
      );
      setToast(`Proctoring event marked ${resolution}`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to update proctoring event');
    }
  };

  const coding = report?.coding_breakdown;
  const psych = report?.psychometric_profile;
  const thinkAloud = report?.think_aloud_analysis ?? coding?.think_aloud_analysis ?? null;
  const recordings = report?.recordings ?? coding?.recordings ?? [];
  const skillEvals = coding?.skill_evaluations ?? [];
  const overallSummary = coding?.overall_summary;
  const cand = report?.candidate;
  const initials = (cand?.full_name ?? 'CN')
    .split(' ')
    .map((p: string) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const testPassPct =
    coding?.total_cases > 0 ? Math.round((coding.passed_cases / coding.total_cases) * 100) : 0;
  const psychCompletionPct =
    psych?.items_total > 0 ? Math.round((psych.items_answered / psych.items_total) * 100) : 0;

  return (
    <RecruiterShell
      breadcrumb={`Analysis / ${cand?.full_name ?? 'Candidate Report'}`}
      title={cand?.full_name ?? 'Assessment report'}
      subtitle={
        report
          ? `${report.campaign?.job_title ?? 'Assessment'} · ${cand?.years_of_experience ?? 0} yrs experience · ${cand?.email ?? ''}`
          : 'Loading report…'
      }
      headerAction={
        <div className="flex items-center gap-2.5">
          <Link href="/analysis">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to analysis
            </Button>
          </Link>
          {report && (
            <>
              <Button variant="secondary" size="sm" onClick={exportJson}>
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </Button>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print / PDF
              </Button>
            </>
          )}
        </div>
      }
      toastMessage={toast}
      onDismissToast={() => setToast(null)}
    >
      {!report ? (
        <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
          Loading candidate report…
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top Summary Card */}
          <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1E296B] text-base font-bold text-white">
                  {initials}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-[#0F172A]">{cand?.full_name}</h2>
                    <AssessmentTypeBadge type={report.assigned_assessment_type} />
                    <WorkflowStatusPill status="COMPLETED" />
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    {cand?.candidate_number || 'Candidate'} · External ID:{' '}
                    {report.external_candidate_id ?? 'None'} · Generated{' '}
                    {new Date(report.generated_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Human Reviewer Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={shortlistStatus}
                  onChange={(e) => setShortlistStatus(e.target.value)}
                  className="h-9 rounded-[8px] border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A]"
                >
                  <option value="UNREVIEWED">Unreviewed</option>
                  <option value="SHORTLISTED">Shortlisted</option>
                  <option value="HOLD">Hold</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <Button variant="primary" size="sm" onClick={saveReview}>
                  Save review
                </Button>
              </div>
            </div>

            {/* 3 Decoupled KPI Progress Cards (animated on load, never blended!) */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                  <span>Coding score (Technical)</span>
                  <span className="text-base font-bold text-[#1E296B] sb-tabular">
                    {report.coding_score_pct !== null ? (
                      <AnimatedNumber value={report.coding_score_pct} suffix="%" />
                    ) : (
                      'N/A'
                    )}
                  </span>
                </div>
                <div className="mt-2.5">
                  <AnimatedProgressBar
                    targetPct={report.coding_score_pct ?? 0}
                    colorClass="bg-[#1E296B]"
                    delayMs={60}
                  />
                </div>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                  <span>Test cases passed (Public + Hidden)</span>
                  <span className="text-base font-bold text-[#059669] sb-tabular">
                    {coding?.total_cases ? (
                      <>
                        {coding.passed_cases}/{coding.total_cases} (
                        <AnimatedNumber value={testPassPct} suffix="%" />)
                      </>
                    ) : (
                      'N/A'
                    )}
                  </span>
                </div>
                <div className="mt-2.5">
                  <AnimatedProgressBar
                    targetPct={testPassPct}
                    colorClass="bg-[#10B981]"
                    delayMs={140}
                  />
                </div>
              </div>

              <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                  <span>Psychometric (WBPI-40) answered</span>
                  <span className="text-base font-bold text-[#6D5DFC] sb-tabular">
                    {psych ? (
                      <>
                        {psych.items_answered}/{psych.items_total} (
                        <AnimatedNumber value={psychCompletionPct} suffix="%" />)
                      </>
                    ) : (
                      'Not assigned'
                    )}
                  </span>
                </div>
                <div className="mt-2.5">
                  <AnimatedProgressBar
                    targetPct={psychCompletionPct}
                    colorClass="bg-[#6D5DFC]"
                    delayMs={220}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
              <span>
                {overallSummary?.evidence_separation_notice ??
                  'Objective execution metrics are separated from behavioural preferences. Behavioural results are non-diagnostic and human reviewers remain the decision makers.'}
              </span>
            </div>
          </div>

          {/* Tabbed Evidence Card */}
          <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
            <div className="flex flex-wrap items-center gap-6 border-b border-[#E2E8F0] px-6 pt-4">
              {[
                { id: 'overview', label: 'Overview & Skill Evidence' },
                { id: 'coding', label: 'Coding Q&A & Execution' },
                { id: 'psychometric', label: 'Psychometric Profile' },
                { id: 'proctoring', label: `Recordings & Proctoring (${recordings.length} video · ${proctorEvents.length} events)` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as any)}
                  className={`pb-3 text-sm font-semibold ${
                    tab === t.id
                      ? 'border-b-2 border-[#1E296B] text-[#1E296B]'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-6">
              {/* TAB 1: OVERVIEW */}
              {tab === 'overview' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="space-y-4">
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Assessed skill evaluation (evidence-backed)
                    </h3>
                    {(coding?.problems?.length ?? 0) > 0 && (
                      <InteractiveCodingChart problems={coding.problems} />
                    )}
                    {skillEvals.length > 0 ? (
                      <div className="space-y-3">
                        {skillEvals.map((se: any) => (
                          <div
                            key={se.skill_name}
                            className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-bold text-[#0F172A]">
                                {se.skill_name}
                              </span>
                              <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#1E296B] sb-tabular">
                                {se.rating} · {se.score_pct}%
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs text-[#475569]">{se.evidence}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748B]">
                        No coding skill tags evaluated in this session.
                      </p>
                    )}

                    {overallSummary && (
                      <div className="rounded-[10px] border border-[#E2E8F0] bg-white p-4 space-y-2.5 text-xs">
                        <p className="font-bold text-[#0F172A]">Recommended interview follow-ups</p>
                        <ul className="list-disc space-y-1 pl-4 text-[#334155]">
                          {(overallSummary.follow_up_topics ?? []).map((t: string, i: number) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="rounded-[10px] border border-[#DDD6FE] bg-[#F5F3FF]/60 p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#5B21B6]">
                          <Mic className="h-4 w-4" />
                          Think-Aloud Verbal Reasoning Evaluation
                        </span>
                        {thinkAloud && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5B21B6] sb-tabular">
                            {thinkAloud.total_words} words · ~{thinkAloud.estimated_wpm} WPM
                          </span>
                        )}
                      </div>
                      {thinkAloud ? (
                        <>
                          <p className="text-[#334155]">{thinkAloud.communication_summary}</p>
                          {(thinkAloud.technical_reasoning_concepts?.length ?? 0) > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {thinkAloud.technical_reasoning_concepts.map((c: string) => (
                                <span
                                  key={c}
                                  className="rounded-full border border-[#DDD6FE] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5B21B6]"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                          {(thinkAloud.transcript_excerpt?.length ?? 0) > 0 && (
                            <div className="max-h-36 overflow-y-auto rounded-[8px] border border-[#E2E8F0] bg-white p-2.5 space-y-1 text-[11px] text-[#334155]">
                              {thinkAloud.transcript_excerpt.map((seg: any, idx: number) => (
                                <p key={idx}>
                                  <span className="font-mono text-[#64748B]">
                                    [{new Date(seg.recorded_at).toLocaleTimeString()}]
                                  </span>{' '}
                                  {seg.text}
                                </p>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-[#64748B]">
                          No spoken think-aloud transcript segments captured for this session.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Workplace behavioural tendencies (WBPI-40)
                    </h3>
                    {psych ? (
                      <div className="space-y-2.5">
                        {Object.values(psych.dimensions ?? {}).map((d: any, i: number) => (
                          <div
                            key={d.dimension}
                            className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className="text-[#0F172A]">{d.label}</span>
                              <span className="text-[#6D5DFC] sb-tabular">
                                {d.score}/100 ({d.band})
                              </span>
                            </div>
                            <div className="mt-1.5">
                              <AnimatedProgressBar
                                targetPct={d.score}
                                colorClass={d.band === 'NOT_ANSWERED' ? 'bg-[#94A3B8]' : 'bg-[#6D5DFC]'}
                                heightClass="h-1.5"
                                delayMs={80 + i * 50}
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-[#64748B]">{d.pole_description}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748B]">
                        Psychometric assessment was not assigned to this candidate.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: CODING Q&A */}
              {tab === 'coding' && (
                <div className="space-y-5">
                  {coding?.problems?.length ? (
                    coding.problems.map((p: any, idx: number) => (
                      <div
                        key={p.question_id}
                        className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-[#1E296B] px-2 py-0.5 text-xs font-bold text-white">
                              P{idx + 1}
                            </span>
                            <h4 className="text-sm font-bold text-[#0F172A]">{p.title}</h4>
                            {p.language && (
                              <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569] border border-[#E2E8F0]">
                                {formatLanguageLabel(p.language)}
                              </span>
                            )}
                          </div>
                          <span className="rounded-full bg-[#ECFDF5] px-3 py-0.5 text-xs font-bold text-[#047857] sb-tabular">
                            {p.score_awarded}/{p.max_score} pts · {p.passed_cases}/{p.total_cases} cases
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
                          <div className="rounded bg-white p-2.5 border border-[#E2E8F0]">
                            <p className="text-[#64748B]">Public tests</p>
                            <p className="font-bold text-[#0F172A] sb-tabular">
                              {p.public_passed ?? 0}/{p.public_total ?? 0}
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5 border border-[#E2E8F0]">
                            <p className="text-[#64748B]">Hidden tests</p>
                            <p className="font-bold text-[#0F172A] sb-tabular">
                              {p.hidden_passed ?? 0}/{p.hidden_total ?? 0}
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5 border border-[#E2E8F0]">
                            <p className="text-[#64748B]">Avg execution time</p>
                            <p className="font-bold text-[#0F172A] sb-tabular">
                              {p.execution_time_ms ?? 0} ms
                            </p>
                          </div>
                          <div className="rounded bg-white p-2.5 border border-[#E2E8F0]">
                            <p className="text-[#64748B]">Peak memory</p>
                            <p className="font-bold text-[#0F172A] sb-tabular">
                              {p.memory_used_kb ?? 0} KB
                            </p>
                          </div>
                        </div>

                        {p.source_code && (
                          <pre className="overflow-x-auto rounded-[10px] bg-[#0B1020] p-4 font-mono text-xs text-slate-100">
                            <code>{p.source_code}</code>
                          </pre>
                        )}

                        <div className="rounded-[8px] border border-[#E2E8F0] bg-white p-3 text-xs text-[#334155]">
                          <p>
                            <strong>Complexity &amp; edge-case evidence:</strong> {p.complexity_notes}
                          </p>
                          <p className="mt-1">
                            <strong>Code quality notes:</strong> {p.code_quality_notes}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-[#64748B]">No coding problems in this assessment.</p>
                  )}
                </div>
              )}

              {/* TAB 3: PSYCHOMETRIC */}
              {tab === 'psychometric' && (
                <div className="space-y-4">
                  {psych ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#DDD6FE] bg-[#F5F3FF] p-4 text-xs">
                        <span className="flex items-center gap-2 font-semibold text-[#5B21B6]">
                          <Sparkles className="h-4 w-4" />
                          Consistency Index: {psych.consistency_index}/100 ({psych.consistency_flag})
                        </span>
                        <span className="text-[#5B21B6] sb-tabular">
                          Median response latency: {psych.median_latency_ms} ms
                        </span>
                      </div>

                      <InteractivePsychometricRadar dimensions={Object.values(psych.dimensions ?? {})} />

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {Object.values(psych.dimensions ?? {}).map((d: any, i: number) => (
                          <div
                            key={d.dimension}
                            className="rounded-[12px] border border-[#E2E8F0] bg-white p-4"
                          >
                            <div className="flex items-center justify-between">
                              <h4 className="text-sm font-bold text-[#0F172A]">{d.label}</h4>
                              <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#1E296B] sb-tabular">
                                {d.score} / 100 · {d.band}
                              </span>
                            </div>
                            <div className="mt-2.5">
                              <AnimatedProgressBar
                                targetPct={d.score}
                                colorClass={d.band === 'NOT_ANSWERED' ? 'bg-[#94A3B8]' : 'bg-[#6D5DFC]'}
                                delayMs={80 + i * 60}
                              />
                            </div>
                            <p className="mt-2 text-xs text-[#475569]">{d.pole_description}</p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs text-[#92400E] space-y-1">
                        <p className="font-bold">Interpretation limitations ({psych.disclaimer_version})</p>
                        <p>{psych.disclaimer}</p>
                        <ul className="list-disc pl-4 pt-1">
                          {(psych.limitations ?? []).map((lim: string, i: number) => (
                            <li key={i}>{lim}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[#64748B]">No psychometric data available.</p>
                  )}
                </div>
              )}

              {/* TAB 4: PROCTORING & NOTES */}
              {tab === 'proctoring' && (
                <div className="space-y-5">
                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                    <div className="flex items-center gap-2 font-bold text-[#0F172A]">
                      {report.proctoring_summary?.integrity_signal === 'CLEAN' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-[#D97706]" />
                      )}
                      Integrity Signal: {report.proctoring_summary?.integrity_signal}
                    </div>
                    <p className="mt-1 text-[#475569]">{report.proctoring_summary?.review_note}</p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#0F172A]">
                      Human reviewer notes
                    </label>
                    <textarea
                      rows={3}
                      value={reviewerNotes}
                      onChange={(e) => setReviewerNotes(e.target.value)}
                      placeholder="Add technical interview feedback or hiring manager notes…"
                      className="w-full rounded-[8px] border border-[#CBD5E1] p-3 text-sm"
                    />
                    <div className="mt-2 flex justify-end">
                      <Button variant="primary" size="sm" onClick={saveReview}>
                        Save notes &amp; decision
                      </Button>
                    </div>
                  </div>

                  {recordings.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                        Recorded Session Streams ({recordings.length})
                      </h4>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {recordings.map((rec: any) => (
                          <RecordingPlaybackCard key={rec.recording_id} rec={rec} />
                        ))}
                      </div>
                    </div>
                  )}

                  {proctorEvents.length > 0 && (
                    <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#64748B]">
                          <tr>
                            <th className="px-4 py-2.5">Event</th>
                            <th className="px-4 py-2.5">Severity</th>
                            <th className="px-4 py-2.5">Occurred at</th>
                            <th className="px-4 py-2.5">Resolution</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {proctorEvents.map((ev) => (
                            <tr key={ev._id}>
                              <td className="px-4 py-2.5 font-mono">{ev.event_type}</td>
                              <td className="px-4 py-2.5">{ev.severity}</td>
                              <td className="px-4 py-2.5 text-[#64748B]">
                                {new Date(ev.occurred_at).toLocaleString()}
                              </td>
                              <td className="px-4 py-2.5">
                                <WorkflowStatusPill status={ev.reviewer_resolution ?? 'PENDING'} />
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void resolveProctoringEvent(ev._id, 'DISMISSED')}
                                  >
                                    Dismiss
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void resolveProctoringEvent(ev._id, 'NOTED')}
                                  >
                                    Note
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void resolveProctoringEvent(ev._id, 'ESCALATED')}
                                    className="text-[#DC2626]"
                                  >
                                    Escalate
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </RecruiterShell>
  );
}
