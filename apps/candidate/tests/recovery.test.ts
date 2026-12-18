import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearQueuedPsychResponses,
  enqueuePsychResponse,
  getQueuedPsychResponses,
  loadLocalDraft,
  purgeSessionLocalData,
  saveLocalDraft,
} from '../src/lib/recovery';

describe('Candidate Local Autosave & Network Recovery', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('persists and restores coding drafts locally and purges on submission', () => {
    saveLocalDraft('sess-1', 'q-1', 'typescript', 'export function solve() { return 42; }');
    expect(loadLocalDraft('sess-1', 'q-1', 'typescript')).toBe(
      'export function solve() { return 42; }'
    );

    purgeSessionLocalData('sess-1');
    expect(loadLocalDraft('sess-1', 'q-1', 'typescript')).toBeNull();
  });

  it('queues psychometric responses during offline periods and deduplicates by item_code', () => {
    enqueuePsychResponse('sess-2', {
      item_code: 'WBPI_DOM_01',
      dimension_code: 'DOM',
      response_value: '3',
      latency_ms: 1200,
    });
    enqueuePsychResponse('sess-2', {
      item_code: 'WBPI_DOM_01',
      dimension_code: 'DOM',
      response_value: '5',
      latency_ms: 1800,
    });

    const queued = getQueuedPsychResponses('sess-2');
    expect(queued).toHaveLength(1);
    expect(queued[0].response_value).toBe('5');

    clearQueuedPsychResponses('sess-2');
    expect(getQueuedPsychResponses('sess-2')).toHaveLength(0);
  });
});
