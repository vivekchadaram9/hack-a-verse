'use client';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export const CANDIDATE_APP_URL =
  process.env.NEXT_PUBLIC_CANDIDATE_APP_URL ?? 'http://localhost:3002';

export interface StoredUser {
  user_id: string;
  full_name: string;
  email: string;
  role: 'PLATFORM_SUPER_ADMIN' | 'ORG_ADMIN' | 'RECRUITER' | 'HIRING_MANAGER';
}

export interface StoredOrg {
  organisation_id: string;
  name: string;
  slug: string;
  plan_tier: string;
}

const TOKEN_KEY = 'sb_recruiter_token';
const USER_KEY = 'sb_recruiter_user';
const ORG_KEY = 'sb_recruiter_org';

export function getAuthSession(): {
  token: string | null;
  user: StoredUser | null;
  org: StoredOrg | null;
} {
  if (typeof window === 'undefined') {
    return { token: null, user: null, org: null };
  }
  const token = window.localStorage.getItem(TOKEN_KEY);
  const userRaw = window.localStorage.getItem(USER_KEY);
  const orgRaw = window.localStorage.getItem(ORG_KEY);
  return {
    token,
    user: userRaw ? (JSON.parse(userRaw) as StoredUser) : null,
    org: orgRaw ? (JSON.parse(orgRaw) as StoredOrg) : null,
  };
}

export function saveAuthSession(token: string, user: StoredUser, org: StoredOrg): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.localStorage.setItem(ORG_KEY, JSON.stringify(org));
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.localStorage.removeItem(ORG_KEY);
  window.dispatchEvent(new Event('sb-auth-cleared'));
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { isMultipart?: boolean } = {}
): Promise<T> {
  const { token } = getAuthSession();
  if (!token && typeof window !== 'undefined' && !path.includes('/auth/')) {
    clearAuthSession();
    throw new ApiError(401, 'UNAUTHORIZED', 'Session expired — please sign in again.');
  }
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!options.isMultipart && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const code = json?.error?.code ?? 'API_ERROR';
    const message = json?.error?.message ?? `Request failed with HTTP ${res.status}`;
    if (res.status === 401 && typeof window !== 'undefined' && !path.includes('/auth/')) {
      clearAuthSession();
    }
    throw new ApiError(res.status, code, message);
  }

  return json.data as T;
}

export async function pollBackgroundJob(
  jobId: string,
  onTick?: (status: string) => void
): Promise<any> {
  for (let i = 0; i < 150; i += 1) {
    const job = await apiFetch<any>(`/api/v1/jobs/${jobId}`);
    onTick?.(job.status);
    if (job.status === 'COMPLETED') {
      return job;
    }
    if (job.status === 'FAILED') {
      throw new ApiError(500, 'JOB_FAILED', job.error_message || 'Background job failed');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new ApiError(504, 'JOB_TIMEOUT', 'Background job timed out');
}
