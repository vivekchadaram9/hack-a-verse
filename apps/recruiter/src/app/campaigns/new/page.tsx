'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AllowedLanguage,
  AssessmentType,
  Difficulty,
  DimensionCode,
  ExtractedSkill,
  formatLanguageLabel,
  normalizeLanguageCode,
  Seniority,
} from '@signalbench/contracts';
import { Button } from '@signalbench/ui';
import { RecruiterShell } from '@/components/RecruiterShell';
import { AssessmentTypeBadge, WorkflowStatusPill } from '@/components/AssessmentBadges';
import { WizardSummarySidebar } from '@/components/wizard/WizardSummarySidebar';
import {
  API_BASE_URL,
  apiFetch,
  CANDIDATE_APP_URL,
  getAuthSession,
  pollBackgroundJob,
} from '@/lib/api';

const DIMENSIONS: Array<{ code: DimensionCode; label: string }> = [
  { code: 'DOM', label: 'Assertiveness' },
  { code: 'EXT', label: 'Social interaction' },
  { code: 'PAT', label: 'Pace preference' },
  { code: 'FRM', label: 'Structure preference' },
  { code: 'ADP', label: 'Adaptability' },
  { code: 'DEC', label: 'Decision making' },
  { code: 'LED', label: 'Leadership tendency' },
  { code: 'COL', label: 'Collaboration preferences' },
];

interface DraftCandidate {
  campaign_candidate_id?: string;
  candidate_number: string;
  full_name: string;
  email: string;
  years_of_experience: number;
  assigned_assessment_type: AssessmentType;
  invite_url?: string;
  status?: string;
}

function WizardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const draftParam = searchParams.get('draft');

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [campaignId, setCampaignId] = useState<string | null>(draftParam);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  // Step 1: JD & Skills
  const [campaignName, setCampaignName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [seniority, setSeniority] = useState<Seniority>('MID');
  const [minYoe, setMinYoe] = useState(0);
  const [maxYoe, setMaxYoe] = useState(5);
  const [jdText, setJdText] = useState('');
  const [skills, setSkills] = useState<ExtractedSkill[]>([]);
  const [catalogSkills, setCatalogSkills] = useState<any[]>([]);
  const [newSkillName, setNewSkillName] = useState('');
  const [jdProviderMode, setJdProviderMode] = useState<string>('');

  // Step 2: Candidates
  const [defaultAssessmentType, setDefaultAssessmentType] = useState<AssessmentType>('COMBINED');
  const [candidateTab, setCandidateTab] = useState<'manual' | 'excel'>('manual');
  const [manualNumber, setManualNumber] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualYoe, setManualYoe] = useState<string>('');
  const [candidates, setCandidates] = useState<DraftCandidate[]>([]);
  const [importPreview, setImportPreview] = useState<any | null>(null);

  // Step 3: Assessment Setup & Questions
  const [questionCount, setQuestionCount] = useState(2);
  const [variantCount, setVariantCount] = useState(2);
  const [codingDuration, setCodingDuration] = useState(45);
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');
  const [allowedLanguages, setAllowedLanguages] = useState<AllowedLanguage[]>([
    'typescript',
    'python',
  ]);
  const [enableScreenShare, setEnableScreenShare] = useState(true);
  const [enableCameraProctoring, setEnableCameraProctoring] = useState(true);
  const [enableMicCheck, setEnableMicCheck] = useState(true);
  const [psychDuration, setPsychDuration] = useState(15);
  const [psychCount, setPsychCount] = useState(40);
  const [psychDimensions, setPsychDimensions] = useState<DimensionCode[]>(
    DIMENSIONS.map((d) => d.code)
  );
  const [reportVisibility, setReportVisibility] = useState<
    'RECRUITER_ONLY' | 'RECRUITER_AND_CANDIDATE'
  >('RECRUITER_ONLY');
  const [questions, setQuestions] = useState<any[]>([]);
  const [assessmentLocked, setAssessmentLocked] = useState(false);

  // Step 4: Schedule & Publish
  const [scheduleStart, setScheduleStart] = useState(() =>
    new Date(Date.now() + 60_000).toISOString().slice(0, 16)
  );
  const [expiresAt, setExpiresAt] = useState(() =>
    new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16)
  );
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [instructions, setInstructions] = useState('');
  const [publishedResult, setPublishedResult] = useState<any | null>(null);

  useEffect(() => {
    apiFetch<{ skills: any[] }>('/api/v1/skills/catalog')
      .then((res) => setCatalogSkills(res.skills ?? []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!draftParam) return;
    let active = true;
    (async () => {
      try {
        const [detail, qRes, candRes] = await Promise.all([
          apiFetch<any>(`/api/v1/campaigns/${draftParam}`),
          apiFetch<{ questions: any[] }>(`/api/v1/campaigns/${draftParam}/questions`),
          apiFetch<{ candidates: any[] }>(`/api/v1/campaigns/${draftParam}/candidates`),
        ]);
        if (!active) return;
        const c = detail.campaign;
        setCampaignName(c.title);
        setJobTitle(c.job_title || c.title);
        setDepartment(c.department || 'Engineering');
        setSeniority(c.target_seniority || 'MID');
        setMinYoe(c.min_experience_years ?? 2);
        setMaxYoe(c.max_experience_years ?? 6);
        if (detail.job_description) {
          setJdText(detail.job_description.raw_text || '');
          setSkills(detail.job_description.skills || []);
        }
        if (detail.assessment) {
          setAssessmentLocked(Boolean(detail.assessment.is_locked));
          setDefaultAssessmentType(detail.assessment.assessment_type || 'COMBINED');
          const cfg = detail.assessment.configuration;
          if (cfg) {
            setCodingDuration(cfg.coding_duration_minutes ?? 45);
            setDifficulty(cfg.difficulty ?? 'MEDIUM');
            setAllowedLanguages(
              Array.from(
                new Set((cfg.allowed_languages ?? ['typescript', 'python']).map(normalizeLanguageCode))
              )
            );
          }
        }
        setQuestions(qRes.questions ?? []);
        setCandidates(
          (candRes.candidates ?? []).map((r) => ({
            campaign_candidate_id: r.campaign_candidate_id,
            candidate_number: r.candidate_number,
            full_name: r.full_name,
            email: r.email,
            years_of_experience: r.years_of_experience,
            assigned_assessment_type: r.assigned_assessment_type,
            invite_url: r.invite_url,
            status: r.status,
          }))
        );
        setToast('Loaded draft campaign');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load draft');
      }
    })();
    return () => {
      active = false;
    };
  }, [draftParam]);

  const ensureCampaignCreated = async (): Promise<string> => {
    const titleToUse = campaignName.trim() || `${jobTitle.trim() || 'Engineering'} Assessment`;
    if (!campaignName.trim()) setCampaignName(titleToUse);
    if (!campaignId) {
      const created = await apiFetch<{ _id: string }>('/api/v1/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          title: titleToUse,
          job_title: jobTitle.trim() || titleToUse,
          department: department.trim() || 'Engineering',
          target_seniority: seniority,
          assessment_type: defaultAssessmentType,
          duration_minutes: codingDuration,
          candidate_instructions: instructions,
          min_experience_years: Number(minYoe),
          max_experience_years: Number(maxYoe),
        }),
      });
      setCampaignId(created._id);
      return created._id;
    }
    await apiFetch(`/api/v1/campaigns/${campaignId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: titleToUse,
        job_title: jobTitle.trim() || titleToUse,
        department,
        target_seniority: seniority,
        min_experience_years: Number(minYoe),
        max_experience_years: Number(maxYoe),
      }),
    });
    return campaignId;
  };

  const handleExtractSkills = async () => {
    if (jdText.trim().length < 30) {
      setError('Enter or upload at least 30 characters of Job Description text.');
      return;
    }
    setError(null);
    setBusyLabel('Running async JD parsing & AI skill extraction…');
    try {
      const id = await ensureCampaignCreated();
      const job = await apiFetch<{ job_id: string }>(`/api/v1/campaigns/${id}/jd`, {
        method: 'POST',
        body: JSON.stringify({ raw_text: jdText, source_type: 'MANUAL', async: true }),
      });
      await pollBackgroundJob(job.job_id, (st) =>
        setBusyLabel(`Extracting skills (${st})…`)
      );
      const jdRes = await apiFetch<any>(`/api/v1/campaigns/${id}/jd`);
      setSkills(jdRes?.skills ?? []);
      setJdProviderMode(jdRes?.extraction_provider ?? '');
      if (jdRes?.parsed_summary) {
        if (!jobTitle.trim() && jdRes.parsed_summary.role_title) {
          setJobTitle(jdRes.parsed_summary.role_title);
        }
        setMinYoe(jdRes.parsed_summary.min_years_exp ?? minYoe);
        setMaxYoe(jdRes.parsed_summary.max_years_exp ?? maxYoe);
        setSeniority(jdRes.parsed_summary.detected_seniority ?? seniority);
      }
      setToast(`${jdRes?.skills?.length ?? 0} skills extracted with JD evidence`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Skill extraction failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleJdFileUpload = async (file: File) => {
    setError(null);
    setBusyLabel(`Uploading ${file.name} & extracting skills…`);
    try {
      const id = await ensureCampaignCreated();
      const fd = new FormData();
      fd.append('file', file);
      const job = await apiFetch<{ job_id: string }>(`/api/v1/campaigns/${id}/jd`, {
        method: 'POST',
        body: fd,
        isMultipart: true,
      });
      await pollBackgroundJob(job.job_id);
      const jdRes = await apiFetch<any>(`/api/v1/campaigns/${id}/jd`);
      setJdText(jdRes?.raw_text ?? '');
      setSkills(jdRes?.skills ?? []);
      setToast(`Parsed ${file.name} (${jdRes?.skills?.length ?? 0} skills extracted)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JD upload failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleAddManualSkill = () => {
    const clean = newSkillName.trim();
    if (!clean) return;
    setSkills((prev) => [
      ...prev,
      {
        skill_id: `manual-${Date.now()}`,
        name: clean,
        category: 'TECHNICAL',
        importance: 'HIGH',
        proficiency: 'INTERMEDIATE',
        required: true,
        weightage: 10,
        evidence: 'Added manually by recruiter',
        confidence: 1,
        source: 'MANUAL',
        is_selected: true,
      },
    ]);
    setNewSkillName('');
  };

  const saveStep1AndContinue = async () => {
    setError(null);
    if (skills.length === 0) {
      setError('Extract or add at least 1 skill before continuing.');
      return;
    }
    setBusyLabel('Saving campaign & skill configuration…');
    try {
      const id = await ensureCampaignCreated();
      await apiFetch(`/api/v1/campaigns/${id}/skills`, {
        method: 'PUT',
        body: JSON.stringify({
          skills,
          min_experience_years: Number(minYoe),
          max_experience_years: Number(maxYoe),
          target_seniority: seniority,
        }),
      });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save skills');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleAddManualCandidate = async () => {
    if (!manualName.trim() || !manualEmail.trim()) {
      setError('Candidate name and email are required.');
      return;
    }
    const parsedYoe = Number(manualYoe);
    if (manualYoe.trim() !== '' && (!Number.isFinite(parsedYoe) || parsedYoe < 0)) {
      setError('Experience must be a valid non-negative number.');
      return;
    }
    setError(null);
    setBusyLabel('Enrolling candidate…');
    try {
      const id = await ensureCampaignCreated();
      const res = await apiFetch<{ enrolled: any[] }>(
        `/api/v1/campaigns/${id}/candidates/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({
            default_assessment_type: defaultAssessmentType,
            candidates: [
              {
                candidate_number: manualNumber.trim() || undefined,
                full_name: manualName.trim(),
                email: manualEmail.trim(),
                years_of_experience: manualYoe.trim() === '' ? 0 : parsedYoe,
                assigned_assessment_type: defaultAssessmentType,
              },
            ],
          }),
        }
      );
      const roster = await apiFetch<{ candidates: any[] }>(
        `/api/v1/campaigns/${id}/candidates`
      );
      setCandidates(roster.candidates);
      setManualName('');
      setManualEmail('');
      setManualNumber('');
      setManualYoe('');
      setToast(
        res.enrolled?.[0]?.deduplicated
          ? 'Candidate already in campaign (deduplicated)'
          : 'Candidate added to campaign'
      );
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
      const id = await ensureCampaignCreated();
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

  const confirmSpreadsheetImport = async () => {
    if (!importPreview?.valid_rows?.length || !campaignId) return;
    setBusyLabel('Importing validated candidates…');
    try {
      await apiFetch(`/api/v1/campaigns/${campaignId}/candidates/confirm`, {
        method: 'POST',
        body: JSON.stringify({
          default_assessment_type: defaultAssessmentType,
          candidates: importPreview.valid_rows.map((r: any) => ({
            candidate_number: r.candidate_number,
            full_name: r.full_name,
            email: r.email,
            years_of_experience: r.years_of_experience,
            assigned_assessment_type: defaultAssessmentType,
          })),
        }),
      });
      const roster = await apiFetch<{ candidates: any[] }>(
        `/api/v1/campaigns/${campaignId}/candidates`
      );
      setCandidates(roster.candidates);
      setImportPreview(null);
      setToast(`Imported ${roster.candidates.length} candidates into campaign`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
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

  const downloadErrorReportCsv = () => {
    if (!importPreview?.error_report_csv) return;
    const blob = new Blob([importPreview.error_report_csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'candidate-import-errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const assignTypeToAll = async (type: AssessmentType) => {
    if (!campaignId) return;
    await apiFetch(`/api/v1/campaigns/${campaignId}/candidates/bulk-assign`, {
      method: 'PATCH',
      body: JSON.stringify({ assigned_assessment_type: type }),
    });
    setCandidates((prev) => prev.map((c) => ({ ...c, assigned_assessment_type: type })));
    setToast(`Updated all candidates to ${type}`);
  };

  const updateSingleCandidateType = async (ccId: string, type: AssessmentType) => {
    if (!campaignId) return;
    await apiFetch(`/api/v1/campaigns/${campaignId}/candidates/${ccId}`, {
      method: 'PATCH',
      body: JSON.stringify({ assigned_assessment_type: type }),
    });
    setCandidates((prev) =>
      prev.map((c) =>
        c.campaign_candidate_id === ccId ? { ...c, assigned_assessment_type: type } : c
      )
    );
  };

  const removeCandidate = async (ccId: string) => {
    if (!campaignId) return;
    await apiFetch(`/api/v1/campaigns/${campaignId}/candidates/${ccId}`, { method: 'DELETE' });
    setCandidates((prev) => prev.filter((c) => c.campaign_candidate_id !== ccId));
    setToast('Removed candidate from campaign');
  };

  const codingCandidatesCount = useMemo(
    () =>
      candidates.filter(
        (c) => c.assigned_assessment_type === 'CODING' || c.assigned_assessment_type === 'COMBINED'
      ).length,
    [candidates]
  );
  const psychCandidatesCount = useMemo(
    () =>
      candidates.filter(
        (c) =>
          c.assigned_assessment_type === 'PSYCHOMETRIC' ||
          c.assigned_assessment_type === 'COMBINED'
      ).length,
    [candidates]
  );

  const effectiveAssessmentType: AssessmentType =
    codingCandidatesCount > 0 && psychCandidatesCount > 0
      ? 'COMBINED'
      : codingCandidatesCount > 0
        ? 'CODING'
        : psychCandidatesCount > 0
          ? 'PSYCHOMETRIC'
          : defaultAssessmentType;

  const saveConfigAndGenerateQuestions = async (): Promise<boolean> => {
    if (!campaignId) return false;
    setError(null);
    setBusyLabel('Saving config, generating equivalent-difficulty variants & validating in sandbox…');
    try {
      await apiFetch(`/api/v1/campaigns/${campaignId}/configuration`, {
        method: 'PUT',
        body: JSON.stringify({
          assessment_type: effectiveAssessmentType,
          coding_config: {
            difficulty,
            coding_duration_minutes: codingDuration,
            psychometric_soft_minutes: psychDuration,
            allowed_languages: allowedLanguages,
            question_count: questionCount,
            variant_count_per_slot: variantCount,
            equivalent_variants_enabled: true,
            enable_tab_monitoring: true,
            enable_screen_share: enableScreenShare,
            enable_camera_proctoring: enableCameraProctoring,
            enable_mic_check: enableMicCheck,
          },
          psychometric_config: {
            duration_minutes: psychDuration,
            question_count: psychCount,
            dimensions: psychDimensions,
            report_visibility: reportVisibility,
          },
        }),
      });

      if (effectiveAssessmentType !== 'PSYCHOMETRIC') {
        const job = await apiFetch<{ job_id: string }>(
          `/api/v1/campaigns/${campaignId}/questions/generate`,
          {
            method: 'POST',
            body: JSON.stringify({
              question_count: questionCount,
              variant_count_per_slot: variantCount,
              difficulty,
              allowed_languages: allowedLanguages,
              async: true,
            }),
          }
        );
        await pollBackgroundJob(job.job_id, (st) =>
          setBusyLabel(`Generating & sandbox-validating variants (${st})…`)
        );
        const qRes = await apiFetch<{ questions: any[] }>(
          `/api/v1/campaigns/${campaignId}/questions`
        );
        setQuestions(qRes.questions ?? []);
        setAssessmentLocked(false);
        setToast(
          `Generated & sandbox-validated ${qRes.questions?.length ?? 0} question variants`
        );
      } else {
        setToast('Psychometric WBPI-40 configuration saved');
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Question generation failed');
      return false;
    } finally {
      setBusyLabel(null);
    }
  };

  const handleContinueToPublish = async () => {
    if (effectiveAssessmentType !== 'PSYCHOMETRIC' && questions.length === 0) {
      const ok = await saveConfigAndGenerateQuestions();
      if (!ok) return;
    } else if (campaignId) {
      await apiFetch(`/api/v1/campaigns/${campaignId}/configuration`, {
        method: 'PUT',
        body: JSON.stringify({
          assessment_type: effectiveAssessmentType,
          coding_config: {
            difficulty,
            coding_duration_minutes: codingDuration,
            psychometric_soft_minutes: psychDuration,
            allowed_languages: allowedLanguages,
            question_count: questionCount,
            variant_count_per_slot: variantCount,
            equivalent_variants_enabled: true,
            enable_tab_monitoring: true,
            enable_screen_share: enableScreenShare,
            enable_camera_proctoring: enableCameraProctoring,
            enable_mic_check: enableMicCheck,
          },
          psychometric_config: {
            duration_minutes: psychDuration,
            question_count: psychCount,
            dimensions: psychDimensions,
            report_visibility: reportVisibility,
          },
        }),
      }).catch(() => undefined);
    }
    setStep(4);
  };

  const handleRegenerateQuestion = async (qId: string) => {
    if (!campaignId) return;
    setBusyLabel('Regenerating & validating replacement variant…');
    try {
      await apiFetch(`/api/v1/campaigns/${campaignId}/questions/${qId}/regenerate`, {
        method: 'POST',
      });
      const qRes = await apiFetch<{ questions: any[] }>(
        `/api/v1/campaigns/${campaignId}/questions`
      );
      setQuestions(qRes.questions ?? []);
      setToast('Regenerated & sandbox-validated question variant');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regeneration failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleApproveAndLock = async () => {
    if (!campaignId) return;
    setBusyLabel('Approving & locking assessment version…');
    try {
      await apiFetch(`/api/v1/campaigns/${campaignId}/assessment/lock`, { method: 'POST' });
      setAssessmentLocked(true);
      setToast('Assessment version approved & locked');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock assessment');
    } finally {
      setBusyLabel(null);
    }
  };

  const handlePublishSchedule = async () => {
    if (!campaignId) return;
    if (candidates.length === 0) {
      setError('Add at least one candidate in Step 2 before publishing.');
      return;
    }
    setError(null);
    setBusyLabel('Scheduling assessments & generating unguessable invitation links…');
    try {
      if (effectiveAssessmentType !== 'PSYCHOMETRIC') {
        if (questions.length === 0) {
          const ok = await saveConfigAndGenerateQuestions();
          if (!ok) return;
        }
        if (!assessmentLocked) {
          await apiFetch(`/api/v1/campaigns/${campaignId}/assessment/lock`, { method: 'POST' });
          setAssessmentLocked(true);
        }
      }
      const res = await apiFetch<any>(`/api/v1/campaigns/${campaignId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          scheduled_start_at: new Date(scheduleStart).toISOString(),
          expires_at: new Date(expiresAt).toISOString(),
          timezone,
          candidate_instructions: instructions,
          suppress_email: false,
        }),
      });
      setPublishedResult(res);
      setStep(5);
      const emailFailed = res.email_delivery?.failed ?? 0;
      const emailSent = res.email_delivery?.sent ?? 0;
      if (emailFailed > 0) {
        setToast(
          `Links generated (${res.invitations?.length ?? 0}), but ${emailFailed} email(s) failed SMTP delivery. Update SMTP credentials in Settings.`
        );
      } else {
        setToast(
          `Published ${res.invitations?.length ?? 0} invitations and emailed ${emailSent} candidate(s)`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scheduling failed');
    } finally {
      setBusyLabel(null);
    }
  };

  const copyLink = async (relUrl: string) => {
    const full = relUrl.startsWith('http') ? relUrl : `${CANDIDATE_APP_URL}${relUrl}`;
    await navigator.clipboard.writeText(full).catch(() => undefined);
    setToast('Copied candidate invitation link');
  };

  const stepsMeta = [
    { num: 1, title: 'Job requirements', sub: 'JD & skills' },
    { num: 2, title: 'Candidates', sub: 'Add & assign' },
    { num: 3, title: 'Assessment setup', sub: 'Configure & validate' },
    { num: 4, title: 'Publish', sub: 'Schedule & invite' },
  ];

  const handleSaveAndExit = async () => {
    if (campaignName.trim() || jobTitle.trim() || campaignId) {
      try {
        const id = await ensureCampaignCreated();
        if (skills.length > 0) {
          await apiFetch(`/api/v1/campaigns/${id}/skills`, {
            method: 'PUT',
            body: JSON.stringify({
              skills,
              min_experience_years: Number(minYoe),
              max_experience_years: Number(maxYoe),
              target_seniority: seniority,
            }),
          });
        }
      } catch {
        // Navigate cleanly even if validation wasn't met on empty draft
      }
    }
    router.push('/campaigns');
  };

  return (
    <RecruiterShell
      breadcrumb={step === 5 ? 'Campaigns / Published' : 'Campaigns / Create assessment'}
      title={step === 5 ? 'Campaign published' : 'Create assessment campaign'}
      subtitle="Configure role skills, candidate rosters, equivalent-difficulty coding variants, and scheduling."
      headerAction={
        <Button variant="secondary" size="md" onClick={() => void handleSaveAndExit()}>
          Save &amp; exit
        </Button>
      }
      toastMessage={toast}
      onDismissToast={() => setToast(null)}
    >
      {/* Horizontal 4-Step Stepper */}
      {step <= 4 && (
        <div className="mb-6 grid grid-cols-2 gap-3 rounded-[14px] border border-[#E2E8F0] bg-white p-3 shadow-xs md:grid-cols-4">
          {stepsMeta.map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num === 4 && effectiveAssessmentType !== 'PSYCHOMETRIC' && questions.length === 0) {
                    void handleContinueToPublish();
                    return;
                  }
                  setStep(s.num as 1 | 2 | 3 | 4);
                }}
                className={`flex items-center gap-3 rounded-[10px] px-3 py-2 text-left transition-colors ${
                  isCurrent
                    ? 'bg-[#EEF2FF] border border-[#C7D2FE]'
                    : 'hover:bg-[#F8FAFC]'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isCurrent
                      ? 'bg-[#1E296B] text-white'
                      : isDone
                        ? 'bg-[#10B981] text-white'
                        : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" /> : s.num}
                </span>
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">{s.title}</p>
                  <p className="text-[11px] text-[#64748B]">{s.sub}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-center gap-2.5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {busyLabel && (
        <div className="mb-5 flex items-center gap-2.5 rounded-[10px] border border-[#DDD6FE] bg-[#F5F3FF] px-4 py-3 text-xs font-semibold text-[#5B21B6]">
          <RefreshCw className="h-4 w-4 animate-spin" />
          <span>{busyLabel}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* MAIN WIZARD COLUMN */}
        <div className="space-y-6">
          {/* STEP 1: JOB REQUIREMENTS */}
          {step === 1 && (
            <>
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-bold text-[#0F172A]">
                      Campaign &amp; Job Description
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Upload a JD (PDF, DOCX, TXT) or paste text to extract structured skills asynchronously.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]">
                    <Upload className="h-3.5 w-3.5 text-[#6D5DFC]" />
                    Upload JD (PDF / DOCX / TXT)
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleJdFileUpload(f);
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Campaign name *
                    </label>
                    <input
                      type="text"
                      value={campaignName}
                      onChange={(e) => setCampaignName(e.target.value)}
                      placeholder="e.g. Senior Backend Hiring Q4"
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Job title *
                    </label>
                    <input
                      type="text"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="e.g. Senior Node.js Engineer"
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Department
                    </label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Seniority
                    </label>
                    <select
                      value={seniority}
                      onChange={(e) => setSeniority(e.target.value as Seniority)}
                      className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#6D5DFC] focus:outline-none"
                    >
                      <option value="INTERN">Intern</option>
                      <option value="JUNIOR">Junior</option>
                      <option value="MID">Mid-Level</option>
                      <option value="SENIOR">Senior</option>
                      <option value="STAFF">Staff / Principal</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Min experience (yrs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={minYoe}
                      onChange={(e) => setMinYoe(Number(e.target.value))}
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#334155]">
                      Max experience (yrs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={maxYoe}
                      onChange={(e) => setMaxYoe(Number(e.target.value))}
                      className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular focus:border-[#6D5DFC] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Job description text
                  </label>
                  <textarea
                    rows={6}
                    value={jdText}
                    onChange={(e) => setJdText(e.target.value)}
                    placeholder="Paste full job description here…"
                    className="w-full rounded-[8px] border border-[#CBD5E1] p-3 text-sm focus:border-[#6D5DFC] focus:outline-none"
                  />
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs text-[#64748B]">
                      {jdProviderMode
                        ? `Extraction engine: ${jdProviderMode}`
                        : 'Recruiter always retains full control to edit, remove, or add skills.'}
                    </span>
                    <Button
                      variant="accent"
                      size="md"
                      onClick={handleExtractSkills}
                      disabled={Boolean(busyLabel)}
                    >
                      <Sparkles className="h-4 w-4" />
                      Extract skills from JD
                    </Button>
                  </div>
                </div>
              </div>

              {/* Skill Configuration Card */}
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-[15px] font-bold text-[#0F172A]">
                      Skill configuration ({skills.length})
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Review AI evidence, adjust importance/proficiency/weightage, or add custom skills.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      list="predefined-skills-list"
                      value={newSkillName}
                      onChange={(e) => setNewSkillName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddManualSkill())}
                      placeholder="Add custom or predefined skill…"
                      className="h-9 rounded-[8px] border border-[#CBD5E1] px-3 text-xs focus:border-[#6D5DFC] focus:outline-none"
                    />
                    <datalist id="predefined-skills-list">
                      {catalogSkills.map((cs) => (
                        <option key={cs._id} value={cs.name} />
                      ))}
                    </datalist>
                    <Button variant="secondary" size="sm" onClick={handleAddManualSkill}>
                      <Plus className="h-3.5 w-3.5" />
                      Add skill
                    </Button>
                  </div>
                </div>

                {catalogSkills.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    <span className="mr-1 text-[11px] font-semibold text-[#64748B]">
                      Predefined skills:
                    </span>
                    {catalogSkills
                      .filter((cs) => !skills.some((s) => s.name.toLowerCase() === cs.name.toLowerCase()))
                      .slice(0, 12)
                      .map((cs) => (
                        <button
                          key={cs._id}
                          type="button"
                          onClick={() =>
                            setSkills((prev) => [
                              ...prev,
                              {
                                skill_id: cs._id,
                                name: cs.name,
                                category: cs.category,
                                importance: cs.default_importance,
                                proficiency: cs.default_proficiency,
                                required: cs.default_importance === 'HIGH',
                                weightage: cs.default_weightage,
                                evidence: 'Selected from predefined skills catalog',
                                confidence: 1,
                                source: 'MANUAL',
                                is_selected: true,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:border-[#6D5DFC] hover:text-[#1E296B] cursor-pointer"
                        >
                          <Plus className="h-3 w-3 text-[#6D5DFC]" />
                          {cs.name}
                        </button>
                      ))}
                  </div>
                )}

                {skills.length > 0 ? (
                  <div className="overflow-x-auto rounded-[10px] border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5">Skill &amp; JD Evidence</th>
                          <th className="px-3 py-2.5">Importance</th>
                          <th className="px-3 py-2.5">Proficiency</th>
                          <th className="px-3 py-2.5">Weight %</th>
                          <th className="px-3 py-2.5 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {skills.map((s, idx) => (
                          <tr key={s.skill_id ?? `${s.name}-${idx}`}>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-[#0F172A]">{s.name}</span>
                                <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569]">
                                  {s.category}
                                </span>
                                <span className="text-[10px] text-[#6D5DFC] sb-tabular">
                                  {Math.round((s.confidence ?? 0.9) * 100)}% conf
                                </span>
                              </div>
                              {s.evidence && (
                                <p className="mt-1 line-clamp-1 text-[11px] text-[#64748B]">
                                  &ldquo;{s.evidence}&rdquo;
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <select
                                value={s.importance}
                                onChange={(e) => {
                                  const val = e.target.value as any;
                                  setSkills((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, importance: val, required: val === 'HIGH' } : item
                                    )
                                  );
                                }}
                                className="rounded-[6px] border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                              >
                                <option value="HIGH">High (Required)</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="LOW">Low</option>
                              </select>
                            </td>
                            <td className="px-3 py-3">
                              <select
                                value={s.proficiency}
                                onChange={(e) => {
                                  const val = e.target.value as any;
                                  setSkills((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, proficiency: val } : item))
                                  );
                                }}
                                className="rounded-[6px] border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
                              >
                                <option value="BEGINNER">Beginner</option>
                                <option value="INTERMEDIATE">Intermediate</option>
                                <option value="ADVANCED">Advanced</option>
                                <option value="EXPERT">Expert</option>
                              </select>
                            </td>
                            <td className="px-3 py-3">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={s.weightage}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setSkills((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, weightage: val } : item))
                                  );
                                }}
                                className="w-16 rounded-[6px] border border-[#CBD5E1] px-2 py-1 text-xs sb-tabular"
                              />
                            </td>
                            <td className="px-3 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                                className="rounded p-1 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                                aria-label={`Remove ${s.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                    No skills configured yet. Click &ldquo;Extract skills from JD&rdquo; or add skills manually above.
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <Button variant="primary" size="md" onClick={saveStep1AndContinue}>
                    Save &amp; continue to Candidates
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}

          {/* STEP 2: CANDIDATES */}
          {step === 2 && (
            <div className="space-y-6">
              {/* 3 Default Assessment Cards */}
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs">
                <h2 className="text-[15px] font-bold text-[#0F172A]">
                  Default assessment for new candidates
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Choose the default track; you can still override per candidate below.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  {[
                    {
                      id: 'CODING' as AssessmentType,
                      title: 'Coding only',
                      desc: 'Algorithmic & language-specific problem solving',
                      icon: Code2,
                    },
                    {
                      id: 'PSYCHOMETRIC' as AssessmentType,
                      title: 'Psychometric only',
                      desc: 'Original WBPI-40 workplace behavioural profile',
                      icon: Sparkles,
                    },
                    {
                      id: 'COMBINED' as AssessmentType,
                      title: 'Both assessments',
                      desc: 'Technical coding + WBPI-40 behavioural track',
                      icon: Layers,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const selected = defaultAssessmentType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDefaultAssessmentType(opt.id)}
                        className={`rounded-[12px] border p-4 text-left transition-all ${
                          selected
                            ? 'border-[#1E296B] bg-[#EEF2FF]/60 ring-2 ring-[#6D5DFC]/25'
                            : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${selected ? 'text-[#1E296B]' : 'text-[#64748B]'}`} />
                        <p className="mt-2.5 text-sm font-bold text-[#0F172A]">{opt.title}</p>
                        <p className="mt-1 text-xs text-[#64748B]">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manual Entry vs Excel/CSV Tabs */}
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs">
                <div className="mb-5 flex items-center gap-6 border-b border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => setCandidateTab('manual')}
                    className={`pb-3 text-sm font-semibold transition-colors ${
                      candidateTab === 'manual'
                        ? 'border-b-2 border-[#1E296B] text-[#1E296B]'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Manual entry
                  </button>
                  <button
                    type="button"
                    onClick={() => setCandidateTab('excel')}
                    className={`pb-3 text-sm font-semibold transition-colors ${
                      candidateTab === 'excel'
                        ? 'border-b-2 border-[#1E296B] text-[#1E296B]'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Excel / CSV import
                  </button>
                </div>

                {candidateTab === 'manual' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
                      <div className="lg:col-span-2">
                        <label className="mb-1.5 block whitespace-nowrap text-xs font-semibold text-[#334155]">
                          Candidate no. *
                        </label>
                        <input
                          type="text"
                          value={manualNumber}
                          onChange={(e) => setManualNumber(e.target.value)}
                          placeholder="CAND001"
                          className="h-10 w-full rounded-[8px] border border-[#CBD5E1] px-3 text-sm"
                        />
                      </div>
                      <div className="lg:col-span-4">
                        <label className="mb-1.5 block whitespace-nowrap text-xs font-semibold text-[#334155]">
                          Candidate name *
                        </label>
                        <input
                          type="text"
                          value={manualName}
                          onChange={(e) => setManualName(e.target.value)}
                          placeholder="John Doe"
                          className="h-10 w-full rounded-[8px] border border-[#CBD5E1] px-3 text-sm"
                        />
                      </div>
                      <div className="lg:col-span-4">
                        <label className="mb-1.5 block whitespace-nowrap text-xs font-semibold text-[#334155]">
                          Email address *
                        </label>
                        <input
                          type="email"
                          value={manualEmail}
                          onChange={(e) => setManualEmail(e.target.value)}
                          placeholder="john@example.com"
                          className="h-10 w-full rounded-[8px] border border-[#CBD5E1] px-3 text-sm"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="mb-1.5 block whitespace-nowrap text-xs font-semibold text-[#334155]">
                          Experience (yrs) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          step="0.5"
                          value={manualYoe}
                          onChange={(e) => setManualYoe(e.target.value)}
                          placeholder="e.g. 4"
                          className="h-10 w-full rounded-[8px] border border-[#CBD5E1] px-3 text-sm sb-tabular"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-[#64748B]">
                        Candidates are automatically deduplicated per organisation and assigned equivalent-difficulty question variants.
                      </p>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={handleAddManualCandidate}
                        className="shrink-0 whitespace-nowrap"
                      >
                        <Plus className="h-4 w-4" />
                        Add candidate
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-col items-center justify-center rounded-[12px] border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
                      <FileSpreadsheet className="h-8 w-8 text-[#6D5DFC]" />
                      <p className="mt-2 text-sm font-semibold text-[#0F172A]">
                        Upload candidate spreadsheet (.xlsx or .csv)
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Required columns: Candidate Number, Candidate Name, Email Address, Years of Experience
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] bg-[#1E296B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#161F54]">
                          <Upload className="h-3.5 w-3.5" />
                          Select .xlsx / .csv file
                          <input
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleSpreadsheetUpload(f);
                            }}
                          />
                        </label>
                        <Button variant="secondary" size="sm" onClick={downloadTemplateCsv}>
                          <Download className="h-3.5 w-3.5" />
                          Download candidate template
                        </Button>
                      </div>
                    </div>

                    {importPreview && (
                      <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3 text-xs font-semibold">
                            <span className="text-[#059669]">
                              ✓ {importPreview.valid_rows.length} valid rows
                            </span>
                            {importPreview.invalid_rows.length > 0 && (
                              <span className="text-[#DC2626]">
                                ✕ {importPreview.invalid_rows.length} invalid rows
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {importPreview.invalid_rows.length > 0 && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={downloadErrorReportCsv}
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download error report
                              </Button>
                            )}
                            {importPreview.valid_rows.length > 0 && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={confirmSpreadsheetImport}
                              >
                                Confirm import ({importPreview.valid_rows.length})
                              </Button>
                            )}
                          </div>
                        </div>

                        {importPreview.invalid_rows.length > 0 && (
                          <div className="max-h-40 overflow-y-auto rounded border border-[#FECACA] bg-white p-3 text-xs">
                            {importPreview.invalid_rows.map((r: any) => (
                              <div key={r.row_number} className="py-1 text-[#B91C1C]">
                                Row {r.row_number}: {r.errors.join(', ')}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Assigned Candidates Roster */}
              <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
                  <h3 className="text-[15px] font-bold text-[#0F172A]">
                    Assigned candidates ({candidates.length})
                  </h3>
                  {candidates.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#64748B]">Assign type to all:</span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) void assignTypeToAll(e.target.value as AssessmentType);
                        }}
                        className="rounded-[8px] border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium"
                      >
                        <option value="" disabled>
                          Select track…
                        </option>
                        <option value="CODING">Coding only</option>
                        <option value="PSYCHOMETRIC">Psychometric only</option>
                        <option value="COMBINED">Both assessments</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#64748B]">
                      <tr>
                        <th className="px-5 py-3">Candidate</th>
                        <th className="px-4 py-3">Number</th>
                        <th className="px-4 py-3">YOE</th>
                        <th className="px-4 py-3">Candidate assessment type</th>
                        <th className="px-5 py-3 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {candidates.map((c) => (
                        <tr key={c.campaign_candidate_id ?? c.email}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0F172A]">{c.full_name}</p>
                            <p className="text-[#64748B]">{c.email}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-[#475569]">
                            {c.candidate_number}
                          </td>
                          <td className="px-4 py-3 sb-tabular">{c.years_of_experience} yrs</td>
                          <td className="px-4 py-3">
                            <select
                              value={c.assigned_assessment_type}
                              onChange={(e) =>
                                c.campaign_candidate_id &&
                                void updateSingleCandidateType(
                                  c.campaign_candidate_id,
                                  e.target.value as AssessmentType
                                )
                              }
                              className="rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium"
                            >
                              <option value="CODING">Coding only</option>
                              <option value="PSYCHOMETRIC">Psychometric only</option>
                              <option value="COMBINED">Both assessments</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-right">
                            {c.campaign_candidate_id && (
                              <button
                                type="button"
                                onClick={() => void removeCandidate(c.campaign_candidate_id!)}
                                className="text-xs font-semibold text-[#DC2626] hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {candidates.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-[#64748B]">
                            No candidates added yet. Add manually or upload an .xlsx / .csv sheet above.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4">
                  <Button variant="secondary" size="md" onClick={() => setStep(1)}>
                    <ArrowLeft className="h-4 w-4" />
                    Back to JD &amp; skills
                  </Button>
                  <Button variant="primary" size="md" onClick={() => setStep(3)}>
                    Continue to Assessment setup
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: ASSESSMENT SETUP & EQUIVALENT-DIFFICULTY REVIEW */}
          {step === 3 && (
            <div className="space-y-6">
              {/* 3 Count Mini-Cards */}
              <div className="grid grid-cols-3 gap-4">
                <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                  <p className="text-xs text-[#64748B]">Coding track</p>
                  <p className="mt-1 text-2xl font-bold text-[#1E296B] sb-tabular">
                    {codingCandidatesCount}
                  </p>
                </div>
                <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                  <p className="text-xs text-[#64748B]">Psychometric track</p>
                  <p className="mt-1 text-2xl font-bold text-[#6D5DFC] sb-tabular">
                    {psychCandidatesCount}
                  </p>
                </div>
                <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
                  <p className="text-xs text-[#64748B]">Total candidates</p>
                  <p className="mt-1 text-2xl font-bold text-[#0F172A] sb-tabular">
                    {candidates.length}
                  </p>
                </div>
              </div>

              {/* Coding Configuration */}
              {effectiveAssessmentType !== 'PSYCHOMETRIC' && (
                <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[15px] font-bold text-[#0F172A]">
                        Coding assessment &amp; equivalent-difficulty variants
                      </h3>
                      <p className="text-xs text-[#64748B]">
                        Generates multiple rubric-equivalent variants per slot and validates every reference solution against public, edge, boundary &amp; performance tests.
                      </p>
                    </div>
                    {assessmentLocked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
                        <Lock className="h-3.5 w-3.5" />
                        Version Locked
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Questions (1–6)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={questionCount}
                        onChange={(e) => setQuestionCount(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Variants / slot (1–3)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={3}
                        value={variantCount}
                        onChange={(e) => setVariantCount(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Duration (min)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={240}
                        value={codingDuration}
                        onChange={(e) => setCodingDuration(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Difficulty
                      </label>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="EASY">Easy</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HARD">Hard</option>
                        <option value="MIXED">Mixed</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                      Allowed programming languages
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {(['typescript', 'python', 'java', 'go', 'cpp'] as AllowedLanguage[]).map(
                        (lang) => {
                          const active = allowedLanguages.includes(lang);
                          return (
                            <button
                              key={lang}
                              type="button"
                              onClick={() => {
                                setAllowedLanguages((prev) =>
                                  prev.includes(lang)
                                    ? prev.length > 1
                                      ? prev.filter((l) => l !== lang)
                                      : prev
                                    : [...prev, lang]
                                );
                              }}
                              className={`rounded-[8px] border px-3 py-1.5 text-xs font-semibold ${
                                active
                                  ? 'border-[#1E296B] bg-[#EEF2FF] text-[#1E296B]'
                                  : 'border-[#CBD5E1] bg-white text-[#475569]'
                              }`}
                            >
                              {formatLanguageLabel(lang)}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>

                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-[#334155]">
                      Live Proctoring &amp; Continuous Recording Controls
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                      <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2">
                        <input
                          type="checkbox"
                          checked={enableScreenShare}
                          onChange={(e) => setEnableScreenShare(e.target.checked)}
                        />
                        <span>Record Entire Screen Share</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2">
                        <input
                          type="checkbox"
                          checked={enableCameraProctoring}
                          onChange={(e) => setEnableCameraProctoring(e.target.checked)}
                        />
                        <span>Record Candidate Camera</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white px-3 py-2">
                        <input
                          type="checkbox"
                          checked={enableMicCheck}
                          onChange={(e) => setEnableMicCheck(e.target.checked)}
                        />
                        <span>Record Mic &amp; Think-Aloud Speech</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <Button
                      variant="accent"
                      size="md"
                      onClick={saveConfigAndGenerateQuestions}
                      disabled={Boolean(busyLabel)}
                    >
                      <Sparkles className="h-4 w-4" />
                      Generate &amp; Validate Question Variants
                    </Button>
                    {questions.length > 0 && !assessmentLocked && (
                      <Button variant="primary" size="md" onClick={handleApproveAndLock}>
                        <Lock className="h-4 w-4" />
                        Approve &amp; Lock Question Set
                      </Button>
                    )}
                  </div>

                  {/* Generated Questions & Variants Review */}
                  {questions.length > 0 && (
                    <div className="mt-4 space-y-4 border-t border-[#E2E8F0] pt-4">
                      {questions.map((q) => (
                        <div
                          key={q._id}
                          className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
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
                                onClick={() => handleRegenerateQuestion(q._id)}
                              >
                                <RefreshCw className="h-3 w-3" />
                                Regenerate
                              </Button>
                            )}
                          </div>

                          <p className="whitespace-pre-wrap text-xs text-[#334155]">
                            {q.prompt_markdown}
                          </p>

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="rounded-[8px] border border-[#E2E8F0] bg-white p-3">
                              <p className="text-[11px] font-bold text-[#0F172A]">
                                Public Sample Cases ({q.public_test_cases?.length ?? 0})
                              </p>
                              <div className="mt-2 space-y-1.5 font-mono text-[11px] text-[#334155]">
                                {(q.public_test_cases ?? []).map((tc: any) => (
                                  <div key={tc.test_case_id} className="rounded bg-[#F8FAFC] p-1.5">
                                    In: {tc.input_data} → Out: {tc.expected_output}
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div className="rounded-[8px] border border-[#E2E8F0] bg-white p-3">
                              <p className="text-[11px] font-bold text-[#0F172A]">
                                Hidden Evaluation Metadata ({q.hidden_test_metadata?.total_hidden ?? 0}{' '}
                                server-locked cases)
                              </p>
                              <p className="mt-1 text-[11px] text-[#64748B]">
                                Actual hidden I/O is never serialized to candidate bundles.
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {Object.entries(q.hidden_test_metadata?.categories ?? {}).map(
                                  ([cat, count]) => (
                                    <span
                                      key={cat}
                                      className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#1E296B]"
                                    >
                                      {cat}: {String(count)}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Psychometric Configuration */}
              {effectiveAssessmentType !== 'CODING' && (
                <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-4">
                  <h3 className="text-[15px] font-bold text-[#0F172A]">
                    Psychometric assessment (Original WBPI-40)
                  </h3>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Soft duration (min)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={90}
                        value={psychDuration}
                        onChange={(e) => setPsychDuration(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Number of items
                      </label>
                      <input
                        type="number"
                        min={8}
                        max={40}
                        value={psychCount}
                        onChange={(e) => setPsychCount(Number(e.target.value))}
                        className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm sb-tabular"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#334155]">
                        Report visibility
                      </label>
                      <select
                        value={reportVisibility}
                        onChange={(e) => setReportVisibility(e.target.value as any)}
                        className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                      >
                        <option value="RECRUITER_ONLY">Recruiter only</option>
                        <option value="RECRUITER_AND_CANDIDATE">Recruiter and candidate</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-semibold text-[#334155]">
                      Workplace behavioural dimensions
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {DIMENSIONS.map((d) => {
                        const checked = psychDimensions.includes(d.code);
                        return (
                          <label
                            key={d.code}
                            className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[#E2E8F0] px-3 py-2 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPsychDimensions((prev) =>
                                  prev.includes(d.code)
                                    ? prev.length > 1
                                      ? prev.filter((x) => x !== d.code)
                                      : prev
                                    : [...prev, d.code]
                                )
                              }
                            />
                            <span className="font-medium text-[#0F172A]">{d.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                    Non-diagnostic guardrail: Behavioural preferences describe workplace style
                    tendencies and are strictly separated from technical coding competence.
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <Button variant="secondary" size="md" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back to Candidates
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void handleContinueToPublish()}
                  disabled={Boolean(busyLabel)}
                >
                  Continue to Publish
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 4: SCHEDULE & PUBLISH */}
          {step === 4 && (
            <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 shadow-xs space-y-5">
              <div>
                <h2 className="text-[16px] font-bold text-[#0F172A]">Schedule &amp; publish</h2>
                <p className="text-xs text-[#64748B]">
                  Set assessment window, timezone, and candidate instructions. Generates unguessable, OTP-protected invite links.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Schedule starts
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduleStart}
                    onChange={(e) => setScheduleStart(e.target.value)}
                    className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Expiry date &amp; time
                  </label>
                  <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334155]">
                    Time zone
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-[8px] border border-[#CBD5E1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">America/New_York (EST)</option>
                    <option value="Europe/London">Europe/London (GMT)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334155]">
                  Candidate instructions
                </label>
                <textarea
                  rows={4}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Enter instructions shown to candidates before starting the assessment..."
                  className="w-full rounded-[8px] border border-[#CBD5E1] p-3 text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="secondary" size="md" onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back to Setup
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handlePublishSchedule}
                  disabled={Boolean(busyLabel)}
                >
                  <Send className="h-4 w-4" />
                  Publish &amp; generate links
                </Button>
              </div>
            </div>
          )}

          {/* STEP 5: POST-PUBLISH INVITATION HANDOFF */}
          {step === 5 && publishedResult && (
            <div className="space-y-6">
              <div className="rounded-[14px] border border-[#A7F3D0] bg-[#ECFDF5] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-7 w-7 text-[#059669]" />
                    <div>
                      <h2 className="text-lg font-bold text-[#064E3B]">
                        Campaign published &amp; {publishedResult.invitations?.length ?? 0} invitations generated
                      </h2>
                      <p className="text-xs text-[#047857]">
                        Each candidate has a unique, unguessable, OTP-verified link with assigned equivalent-difficulty variants.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link href={`/campaigns/${campaignId}`}>
                      <Button variant="secondary" size="sm">
                        Open campaign dashboard
                      </Button>
                    </Link>
                    <Link href="/campaigns">
                      <Button variant="primary" size="sm">
                        View campaigns
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>

              {(publishedResult.email_delivery?.failed ?? 0) > 0 && (
                <div className="rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
                  <p className="font-bold">
                    Email delivery failed for {publishedResult.email_delivery.failed} candidate(s)
                  </p>
                  <p className="mt-1">
                    {publishedResult.email_delivery.errors?.[0] ||
                      'SMTP authentication failed or SMTP is not configured.'}{' '}
                    Update your Google App Password or SMTP credentials in{' '}
                    <Link href="/settings" className="font-semibold underline">
                      Settings &rarr; Email delivery
                    </Link>{' '}
                    and click <strong>Remind</strong> on each candidate to resend.
                  </p>
                </div>
              )}

              <div className="rounded-[14px] border border-[#E2E8F0] bg-white shadow-xs">
                <div className="border-b border-[#E2E8F0] px-5 py-4">
                  <h3 className="text-[15px] font-bold text-[#0F172A]">
                    Individual candidate invitations
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#64748B]">
                      <tr>
                        <th className="px-5 py-3">Candidate</th>
                        <th className="px-4 py-3">Assessment type</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Invitation link</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {(publishedResult.invitations ?? []).map((inv: any) => (
                        <tr key={inv.campaign_candidate_id}>
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-[#0F172A]">{inv.full_name}</p>
                            <p className="text-[#64748B]">
                              {inv.candidate_number} · {inv.email}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <AssessmentTypeBadge type={inv.assigned_assessment_type} />
                          </td>
                          <td className="px-4 py-3.5">
                            <WorkflowStatusPill status={inv.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-3 font-semibold">
                              <a
                                href={`${CANDIDATE_APP_URL}${inv.invite_url}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#1E296B] hover:text-[#6D5DFC]"
                              >
                                Open test
                                <ExternalLink className="h-3 w-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => void copyLink(inv.invite_url)}
                                className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#0F172A]"
                              >
                                <Copy className="h-3 w-3" />
                                Copy link
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* STICKY RIGHT SUMMARY SIDEBAR */}
        <WizardSummarySidebar
          campaignName={campaignName}
          jobTitle={jobTitle}
          seniority={seniority}
          minYoe={minYoe}
          maxYoe={maxYoe}
          skills={skills}
          candidates={candidates}
          codingDurationMin={codingDuration}
          psychometricDurationMin={psychDuration}
          assessmentLocked={assessmentLocked}
          validatedQuestionsCount={questions.filter((q) => q.reference_validated).length}
          totalQuestionsCount={questions.length}
        />
      </div>
    </RecruiterShell>
  );
}

export default function NewCampaignWizardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#64748B]">Loading wizard…</div>}>
      <WizardInner />
    </Suspense>
  );
}
