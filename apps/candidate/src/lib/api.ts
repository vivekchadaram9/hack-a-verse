import type {
  AllowedLanguage,
  CandidateCompletionReceiptDTO,
  CandidateInvitationSummaryDTO,
  CandidateSessionStartDTO,
  CandidateSubmissionSummaryDTO,
  ProctoringEventBatchInput,
  PsychometricResponseBatchInput,
  ReadinessSubmitInput,
} from '@signalbench/contracts';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId: string;
  public readonly details?: Array<Record<string, unknown>>;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId = '',
    details?: Array<Record<string, unknown>>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
    this.name = 'ApiClientError';
  }
}

const TOKEN_PREFIX = 'sb_candidate_jwt_';
const memoryTokenCache = new Map<string, string>();

export function saveCandidateToken(inviteToken: string, jwt: string): void {
  memoryTokenCache.set(inviteToken, jwt);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`${TOKEN_PREFIX}${inviteToken}`, jwt);
    } catch {
      // Ignore storage quota errors in restricted tabs
    }
  }
}

export function getCandidateToken(inviteToken: string): string | null {
  const mem = memoryTokenCache.get(inviteToken);
  if (mem) return mem;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(`${TOKEN_PREFIX}${inviteToken}`);
      if (stored) {
        memoryTokenCache.set(inviteToken, stored);
        return stored;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function clearCandidateToken(inviteToken: string): void {
  memoryTokenCache.delete(inviteToken);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(`${TOKEN_PREFIX}${inviteToken}`);
    } catch {
      // Ignore
    }
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ data: T; serverTime?: string; requestId: string }> {
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers ?? {}),
  };

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.success) {
    const code = json?.error?.code ?? `HTTP_${res.status}`;
    const message = json?.error?.message ?? `Request failed (${res.status})`;
    const requestId = json?.meta?.request_id ?? '';
    const details = json?.error?.details;
    throw new ApiClientError(res.status, code, message, requestId, details);
  }

  return {
    data: json.data as T,
    serverTime: json.meta?.server_time,
    requestId: json.meta?.request_id ?? '',
  };
}

export const candidateApi = {
  async getInvitation(inviteToken: string): Promise<CandidateInvitationSummaryDTO> {
    const { data } = await requestJson<CandidateInvitationSummaryDTO>(
      `/candidate/invitations/${encodeURIComponent(inviteToken)}`
    );
    return data;
  },

  async requestOtp(inviteToken: string, confirmedEmail?: string) {
    const { data } = await requestJson<{
      queued: boolean;
      masked_email: string;
      expires_in_seconds: number;
      resend_cooldown_seconds: number;
      email_delivered?: boolean;
      delivery_status?: string;
      email_error?: string;
    }>('/candidate/otp/request', {
      method: 'POST',
      body: {
        invite_token: inviteToken,
        ...(confirmedEmail ? { confirmed_email: confirmedEmail } : {}),
      },
    });
    return data;
  },

  async verifyOtp(inviteToken: string, otpCode: string) {
    const { data } = await requestJson<{
      access_token: string;
      expires_in_seconds: number;
      session_id: string;
      session_status: string;
    }>('/candidate/otp/verify', {
      method: 'POST',
      body: {
        invite_token: inviteToken,
        otp_code: otpCode,
      },
    });
    return data;
  },

  async submitReadiness(jwt: string, payload: ReadinessSubmitInput) {
    const { data } = await requestJson<{
      session_id: string;
      status: string;
      consent_accepted_at: string;
    }>('/candidate/sessions/readiness', {
      method: 'POST',
      token: jwt,
      body: payload,
    });
    return data;
  },

  async startSession(jwt: string): Promise<CandidateSessionStartDTO> {
    const { data } = await requestJson<CandidateSessionStartDTO>('/candidate/sessions/start', {
      method: 'POST',
      token: jwt,
    });
    return data;
  },

  async getSessionState(jwt: string) {
    const { data } = await requestJson<{
      session_id: string;
      status: string;
      server_time: string;
      coding_deadline_at: string | null;
      saved_drafts_count: number;
      psychometric_answered_count: number;
    }>('/candidate/sessions/state', {
      method: 'GET',
      token: jwt,
    });
    return data;
  },

  async saveCodingDraft(
    jwt: string,
    payload: {
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
      marked_for_review?: boolean;
    }
  ) {
    const { data } = await requestJson<{
      question_id: string;
      language: string;
      marked_for_review: boolean;
      saved_at: string;
    }>('/candidate/sessions/coding/draft', {
      method: 'PUT',
      token: jwt,
      body: payload,
    });
    return data;
  },

  async runSampleTests(
    jwt: string,
    payload: {
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
    }
  ) {
    const { data } = await requestJson<{
      question_id: string;
      language: AllowedLanguage;
      compile_error?: string;
      passed_samples: number;
      total_samples: number;
      sample_results: Array<{
        test_case_id: string;
        input_data: string;
        expected_output: string;
        actual_output: string;
        stderr: string;
        verdict: string;
        execution_time_ms: number;
      }>;
    }>('/candidate/sessions/coding/run-sample', {
      method: 'POST',
      token: jwt,
      body: payload,
    });
    return data;
  },

  async submitCodingSolution(
    jwt: string,
    payload: {
      question_id: string;
      language: AllowedLanguage;
      source_code: string;
    }
  ) {
    const { data } = await requestJson<{
      submission_id: string;
      question_id: string;
      status: 'QUEUED';
    }>('/candidate/sessions/coding/submit', {
      method: 'POST',
      token: jwt,
      body: payload,
    });
    return data;
  },

  async getCodingSubmission(jwt: string, submissionId: string): Promise<CandidateSubmissionSummaryDTO> {
    const { data } = await requestJson<CandidateSubmissionSummaryDTO>(
      `/candidate/sessions/coding/submissions/${encodeURIComponent(submissionId)}`,
      {
        method: 'GET',
        token: jwt,
      }
    );
    return data;
  },

  async savePsychometricResponses(jwt: string, payload: PsychometricResponseBatchInput) {
    const { data } = await requestJson<{
      saved_count: number;
      total_answered: number;
      saved_at: string;
    }>('/candidate/sessions/psychometric/responses', {
      method: 'PUT',
      token: jwt,
      body: payload,
    });
    return data;
  },

  async sendProctoringEvents(jwt: string, payload: ProctoringEventBatchInput) {
    const { data } = await requestJson<{ recorded_count: number }>(
      '/candidate/sessions/proctoring-events',
      {
        method: 'POST',
        token: jwt,
        body: payload,
      }
    );
    return data;
  },

  async uploadRecordingChunk(
    jwt: string,
    streamType: 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO',
    blob: Blob,
    durationSeconds: number
  ) {
    const fd = new FormData();
    fd.append('file', blob, `${streamType.toLowerCase()}.webm`);
    const res = await fetch(
      `${API_BASE_URL}/candidate/sessions/recordings?stream_type=${encodeURIComponent(streamType)}&duration_seconds=${Math.round(durationSeconds)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}` },
        body: fd,
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      throw new ApiClientError(
        res.status,
        json?.error?.code ?? 'UPLOAD_FAILED',
        json?.error?.message ?? 'Recording chunk upload failed'
      );
    }
    return json.data as {
      recording_id: string;
      stream_type: string;
      size_bytes: number;
    };
  },

  async saveThinkAloudTranscript(
    jwt: string,
    segments: Array<{
      question_id?: string | null;
      text: string;
      is_final?: boolean;
      duration_seconds?: number;
      recorded_at?: string;
    }>
  ) {
    const { data } = await requestJson<{ saved_count: number }>(
      '/candidate/sessions/think-aloud',
      {
        method: 'POST',
        token: jwt,
        body: { segments },
      }
    );
    return data;
  },

  async submitAssessment(
    jwt: string,
    sessionId: string,
    reason: 'CANDIDATE_SUBMIT' | 'TIMER_EXPIRED' = 'CANDIDATE_SUBMIT',
    confirmIncomplete = false
  ): Promise<CandidateCompletionReceiptDTO> {
    const { data } = await requestJson<CandidateCompletionReceiptDTO>(
      '/candidate/sessions/submit',
      {
        method: 'POST',
        token: jwt,
        headers: {
          'Idempotency-Key': `submit-${sessionId}`,
        },
        body: {
          confirm_incomplete: confirmIncomplete,
          reason,
        },
      }
    );
    return data;
  },
};
