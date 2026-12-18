import type { AllowedLanguage, CandidateCompletionReceiptDTO, DimensionCode } from '@signalbench/contracts';

const DRAFT_PREFIX = 'sb_draft_';
const PSYCH_QUEUE_PREFIX = 'sb_psych_queue_';
const RECEIPT_PREFIX = 'sb_receipt_';

export function getLocalDraftKey(
  sessionId: string,
  questionId: string,
  language: AllowedLanguage
): string {
  return `${DRAFT_PREFIX}${sessionId}_${questionId}_${language}`;
}

export function saveLocalDraft(
  sessionId: string,
  questionId: string,
  language: AllowedLanguage,
  sourceCode: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getLocalDraftKey(sessionId, questionId, language),
      JSON.stringify({ source_code: sourceCode, updated_at: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalDraft(
  sessionId: string,
  questionId: string,
  language: AllowedLanguage
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      getLocalDraftKey(sessionId, questionId, language)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { source_code?: string };
    return typeof parsed.source_code === 'string' ? parsed.source_code : null;
  } catch {
    return null;
  }
}

export interface QueuedPsychResponse {
  item_code: string;
  dimension_code: DimensionCode;
  response_value: string;
  latency_ms: number;
}

export function enqueuePsychResponse(
  sessionId: string,
  item: QueuedPsychResponse
): QueuedPsychResponse[] {
  const existing = getQueuedPsychResponses(sessionId);
  const filtered = existing.filter((r) => r.item_code !== item.item_code);
  const next = [...filtered, item];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${PSYCH_QUEUE_PREFIX}${sessionId}`, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function getQueuedPsychResponses(sessionId: string): QueuedPsychResponse[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${PSYCH_QUEUE_PREFIX}${sessionId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearQueuedPsychResponses(sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${PSYCH_QUEUE_PREFIX}${sessionId}`);
  } catch {
    // Ignore
  }
}

export function purgeSessionLocalData(sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith(`${DRAFT_PREFIX}${sessionId}_`) ||
          key === `${PSYCH_QUEUE_PREFIX}${sessionId}`)
      ) {
        toRemove.push(key);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

export function saveCompletionReceipt(
  inviteToken: string,
  receipt: CandidateCompletionReceiptDTO
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}${inviteToken}`, JSON.stringify(receipt));
  } catch {
    // Ignore
  }
}

export function loadCompletionReceipt(
  inviteToken: string
): CandidateCompletionReceiptDTO | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${RECEIPT_PREFIX}${inviteToken}`);
    return raw ? (JSON.parse(raw) as CandidateCompletionReceiptDTO) : null;
  } catch {
    return null;
  }
}
