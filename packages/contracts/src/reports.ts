import { z } from 'zod';
import { DimensionCode } from './candidate';

export const WebhookEventTypeSchema = z.enum([
  // Canonical v1 lifecycle events
  'campaign.created',
  'campaign.updated',
  'skills.extracted',
  'candidates.imported',
  'assessment.generated',
  'assessment.scheduled',
  'assessment.invitation.sent',
  'candidate.email_verified',
  'assessment.started',
  'assessment.proctoring_flagged',
  'assessment.submitted',
  'assessment.evaluation.started',
  'assessment.evaluation.completed',
  'assessment.report.generated',
  'assessment.expired',
  'assessment.cancelled',
  // Backward-compatible aliases used by candidate runtime
  'candidate.invited',
  'candidate.started',
  'report.generated',
]);
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;

export interface DimensionScoreResult {
  dimension: DimensionCode;
  label: string;
  score: number; // 0 - 100
  band: 'LOW' | 'BALANCED' | 'HIGH' | 'NOT_ANSWERED';
  pole_description: string;
}

export interface PsychometricEvaluationDTO {
  disclaimer_version: 'WBPI-v1';
  disclaimer: string;
  limitations: string[];
  items_answered: number;
  items_total: number;
  consistency_index: number; // 0 - 100
  consistency_flag:
    | 'CONSISTENT'
    | 'MODERATE_VARIANCE'
    | 'RAPID_RESPONSE_DETECTED'
    | 'INSUFFICIENT_DATA';
  median_latency_ms: number;
  dimensions: Record<DimensionCode, DimensionScoreResult>;
  behavioural_summary: string[];
  computed_at: string;
}

export interface AssessmentReportDTO {
  report_id: string;
  campaign_candidate_id: string;
  external_candidate_id: string | null;
  coding_evaluation: {
    score_pct: number;
    passed_cases: number;
    total_cases: number;
    public_passed?: number;
    public_total?: number;
    hidden_passed?: number;
    hidden_total?: number;
    avg_execution_time_ms?: number;
    max_memory_used_kb?: number;
    compile_error_count?: number;
    runtime_error_count?: number;
    problems: Array<{
      question_id: string;
      title: string;
      language: string | null;
      source_code?: string;
      passed_cases: number;
      total_cases: number;
      public_passed?: number;
      public_total?: number;
      hidden_passed?: number;
      hidden_total?: number;
      execution_time_ms?: number;
      memory_used_kb?: number;
      compile_error?: string;
      runtime_error?: string;
      complexity_notes?: string;
      code_quality_notes?: string;
      score_awarded: number;
      max_score: number;
      status: string;
    }>;
  } | null;
  skill_evaluations?: Array<{
    skill_name: string;
    score_pct: number;
    rating: 'STRONG' | 'PROFICIENT' | 'DEVELOPING' | 'NEEDS_REVIEW';
    evidence: string;
  }>;
  overall_summary?: {
    performance_summary: string;
    strengths: string[];
    identified_gaps: string[];
    interview_validation_areas: string[];
    follow_up_topics: string[];
    evidence_separation_notice: string;
  };
  psychometric_profile: PsychometricEvaluationDTO | null;
  think_aloud_analysis?: {
    total_segments: number;
    total_words: number;
    estimated_wpm: number;
    technical_reasoning_concepts: string[];
    communication_summary: string;
    transcript_excerpt: Array<{
      question_id?: string | null;
      text: string;
      recorded_at: string;
    }>;
  } | null;
  recordings?: Array<{
    recording_id: string;
    stream_type: 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO';
    mime_type: string;
    storage_provider: 'azure-blob' | 'local-blob-store';
    blob_path: string;
    size_bytes: number;
    duration_seconds: number;
    download_url?: string;
    recorded_at: string;
  }>;
  proctoring_summary: {
    integrity_signal: 'CLEAN' | 'LOW_SIGNAL' | 'REVIEW_RECOMMENDED';
    event_counts: Record<string, number>;
    review_note: string;
  };
  generated_at: string;
}
